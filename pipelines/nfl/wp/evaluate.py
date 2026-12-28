"""Choose settings on 2022 and 2023, then score 2024 and 2025 once.

uv run python -m nfl.wp.evaluate tune
uv run python -m nfl.wp.evaluate test

Results and what they mean: docs/evals/nfl-win-probability-v0.md
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace

import numpy as np
import polars as pl

from nfl.download import RAW, verify_inputs
from nfl.wp.data import BENCHMARKS, TEST, TRAIN_THROUGH, TUNE, Tables, build_tables, load_plays
from nfl.wp.engine import FIRST_SEASON, RIDGE, Engine, fit
from nfl.wp.first_down import (
    Baseline,
    TreeSettings,
    can_kneel_out,
    expit,
    fit_first_down,
    inputs,
)
from nfl.wp.kickoff import Kickoffs
from nfl.wp.overtime import Overtime, overtime_rule, overtime_seconds

FLOOR = 0.001  # every model is held to 0.1% to 99.9% when scored, so one upset can't be infinite
BIN = 0.05
DRAWS = 1000
FOLDS = 5


# --- Scoring -------------------------------------------------------------------------------------


def losses(p: np.ndarray, won: np.ndarray) -> np.ndarray:
    p = np.clip(p, FLOOR, 1 - FLOOR)
    return -(won * np.log(p) + (1 - won) * np.log(1 - p))


class Games:
    """Resamples whole games, because every play in a game shares one winner."""

    def __init__(self, game_ids: pl.Series, seed: int = 2028):
        self.of = game_ids.rank("dense").to_numpy().astype(int) - 1
        self.n = self.of.max() + 1
        self.draws = np.random.default_rng(seed).multinomial(
            self.n, np.full(self.n, 1 / self.n), DRAWS
        )

    def sums(self, values: np.ndarray) -> np.ndarray:
        return self.draws @ np.bincount(self.of, values, self.n)

    def mean_range(self, values: np.ndarray) -> tuple[float, float]:
        q = np.quantile(self.sums(values) / self.sums(np.ones(len(values))), [0.05, 0.95])
        return float(q[0]), float(q[1])

    def calibration(self, p: np.ndarray, won: np.ndarray) -> tuple[float, float, float, float]:
        """Average gap between predicted and actual win rates over 5-point bins, in points.

        Then its range from resampling games, which leans high because noise only adds to a sum of
        absolute gaps, and the average gap a perfectly calibrated model would show by chance."""
        bins = np.minimum((p / BIN).astype(int), round(1 / BIN) - 1)
        gaps = [np.where(bins == b, p - won, 0.0) for b in np.unique(bins)]
        total = sum(abs(g.sum()) for g in gaps) / len(p)
        drawn = sum(np.abs(self.sums(g)) for g in gaps) / self.sums(np.ones(len(p)))
        low, high = np.quantile(drawn, [0.05, 0.95])
        noise = sum(np.abs(self.sums(g) - g.sum()) for g in gaps).mean() / len(p)
        return tuple(100 * float(x) for x in (total, low, high, noise))


def report(name: str, frame: pl.DataFrame, p: np.ndarray) -> None:
    won, games = frame["won"].to_numpy(), Games(frame["game_id"])
    loss, brier = losses(p, won), (p - won) ** 2
    cal, low, high, chance = games.calibration(p, won)
    l0, l1 = games.mean_range(loss)
    b0, b1 = games.mean_range(brier)
    print(
        f"| {name} | {frame.height:,} | {games.n:,} | {loss.mean():.4f} ({l0:.4f} to {l1:.4f}) "
        f"| {brier.mean():.4f} ({b0:.4f} to {b1:.4f}) | {cal:.1f} ({low:.1f} to {high:.1f}) "
        f"| {chance:.1f} | {100 * (p.mean() - won.mean()):+.1f} |"
    )


HEADER = (
    "| Slice | Rows | Games | Log loss | Brier "
    "| Calibration error, points | By chance | Predicted minus won |\n"
    "| --- | ---: | ---: | --- | --- | --- | ---: | ---: |"
)


def gap(name: str, frame: pl.DataFrame, ours: np.ndarray, theirs: np.ndarray) -> None:
    low, high = Games(frame["game_id"]).mean_range(ours - theirs)
    print(f"{name}: {np.mean(ours - theirs):+.5f} ({low:+.5f} to {high:+.5f})")


# --- States from the tables ----------------------------------------------------------------------


def states(frame: pl.DataFrame, kind: str, score: str = "score_diff") -> pl.DataFrame:
    return frame.select(
        "season", "playoff", "favored_by", "home", "timeouts", "opponent_timeouts",
        kind=pl.lit(kind), quarter="qtr", seconds_left="half_seconds", score_diff=pl.col(score),
        yards_to_goal=pl.col("yards_to_goal") if kind == "first_down" else pl.lit(None, pl.Float64),
        receives_second_half=pl.col("receives_second_half"),
    )  # fmt: skip


def other_side(frame: pl.DataFrame, score: str = "score_diff") -> pl.DataFrame:
    return frame.with_columns(
        (-pl.col(score)).alias("score_diff"),
        favored_by=-pl.col("favored_by"),
        home=1 - pl.col("home"),
        timeouts="opponent_timeouts",
        opponent_timeouts="timeouts",
        receives_second_half=pl.col("first_half") * (1 - pl.col("receives_second_half")),
        won=1 - pl.col("won"),
    )


def usable_kicks(tables: Tables) -> pl.DataFrame:
    return tables.kickoffs.filter(
        (pl.col("qtr") <= 4) & ~pl.col("free_kick") & pl.col("result").is_not_null()
    ).drop_nulls(["score_diff", "timeouts", "opponent_timeouts"])


def value_after(engine: Engine, kicks: pl.DataFrame) -> np.ndarray:
    """What the receiving team was worth once the kick was over, by the same engine."""
    out = np.zeros(kicks.height)
    result = kicks["result"].to_numpy()
    done = kicks.with_columns(
        half_seconds=(pl.col("half_seconds") - pl.col("seconds").fill_null(0)).clip(0),
        yards_to_goal=pl.col("start"),
    )
    for name, kind, flipped in [
        ("received", "first_down", False),
        ("recovered", "first_down", True),
        ("return_touchdown", "touchdown", False),
        ("kicking_touchdown", "touchdown", True),
    ]:
        here = result == name
        if here.any():
            rows = done.filter(pl.Series(here))
            rows = other_side(rows) if flipped else rows
            points = 6 if kind == "touchdown" else 0
            rows = rows.with_columns(pl.col("score_diff") + points)
            value = engine.win_probability(states(rows, kind))
            out[here] = 1 - value if flipped else value
    return out


def with_kickoffs(engine: Engine, kickoffs: Kickoffs) -> Engine:
    return replace(
        engine,
        kickoffs=kickoffs,
        overtime=Overtime(engine.overtime.drives, kickoffs, engine.tries),
    )


def spread_or_average(engine: Engine, kicks: pl.DataFrame) -> None:
    average = with_kickoffs(engine, engine.kickoffs.averaged())
    p, q = (e.win_probability(states(kicks, "kickoff")) for e in (engine, average))
    won, after = kicks["won"].to_numpy(), value_after(engine, kicks)
    print(f"Mean size of the difference, points: {100 * np.abs(p - q).mean():.2f}")
    late = (kicks["qtr"] == 4) & (kicks["half_seconds"] <= 120)
    for name, mask in [("all kickoffs", np.ones(kicks.height, bool)), ("last 2:00", late)]:
        rows, m = kicks.filter(pl.Series(mask)), np.asarray(mask)
        gap(f"Log loss, spread minus average, {name}", rows, *(losses(x, won)[m] for x in (p, q)))
        gap(
            f"Squared error x1000 against the value after the kick, {name}", rows,
            *(1000 * ((x - after) ** 2)[m] for x in (p, q)),
        )  # fmt: skip


def continuity(engine: Engine, kicks: pl.DataFrame) -> None:
    game_left = pl.col("half_seconds") + 1800 * pl.col("first_half")
    early = kicks.filter(game_left >= 900)
    before = engine.win_probability(states(early, "kickoff"))
    low, high = Games(early["game_id"]).mean_range(100 * (before - value_after(engine, early)))
    move = 100 * (before - value_after(engine, early)).mean()
    print(f"Before the kick minus after, points: {move:+.2f} ({low:+.2f} to {high:+.2f})")


# --- Tune ----------------------------------------------------------------------------------------


def candidates() -> dict[str, tuple]:
    named = {f"additive, ridge {r:g}": (r, None) for r in (1e-5, RIDGE, 1e-4, 3e-4)}
    named |= {f"additive, half-life {h}": (RIDGE, h) for h in (8, 16)}
    for depth, rounds, leaf in [
        (2, 300, 200), (3, 100, 200), (3, 300, 200), (4, 150, 50), (4, 150, 200), (5, 300, 50),
    ]:  # fmt: skip
        named[f"trees, depth {depth}, {rounds} rounds, leaf {leaf}"] = (
            TreeSettings(rounds, depth, leaf=leaf),
            None,
        )
    named["trees, half-life 16"] = (TreeSettings(100, 3), 16)
    return named


def first_down_choice(train: pl.DataFrame, held_out: pl.DataFrame) -> None:
    s, won = inputs(held_out), held_out["won"].to_numpy()
    kneel = can_kneel_out(s)
    close = np.abs(s["score_diff"]) <= 8
    left = s["half_seconds"] + 1800 * s["first_half"]
    slices = {
        "all": np.ones(len(won), bool),
        "Q4": left <= 900,
        "last 2:00, one score": (left <= 120) & close & ~kneel,
    }

    def score(settings: tuple) -> np.ndarray:
        model = fit_first_down(train, settings[0], half_life=settings[1])
        return losses(np.where(kneel, 1.0, model.predict(s)), won)

    base = Baseline.fit(inputs(train), train["won"].to_numpy(), np.ones(train.height))
    found = {"score and spread only": losses(np.where(kneel, 1.0, expit(base.margin(s))), won)}
    named = candidates()
    with ThreadPoolExecutor(3) as pool:
        found |= zip(named, pool.map(score, named.values()), strict=True)
    print("| Model | " + " | ".join(slices) + " |")
    for name, loss in found.items():
        print(f"| {name} | " + " | ".join(f"{loss[m].mean():.4f}" for m in slices.values()) + " |")
    chosen = found[f"additive, ridge {RIDGE:g}"]
    best = min((n for n in found if n.startswith("trees")), key=lambda n: found[n].mean())
    for name, m in slices.items():
        gap(
            f"additive minus {best}, {name}", held_out.filter(pl.Series(m)),
            chosen[m], found[best][m],
        )  # fmt: skip


def tune(tables: Tables) -> None:
    train, held_out = tables.seasons(FIRST_SEASON, TRAIN_THROUGH), tables.seasons(*TUNE)
    first_down_choice(train.first_downs, held_out.first_downs)
    engine = fit(train)
    kicks = usable_kicks(held_out)
    print("\nKickoffs")
    spread_or_average(engine, kicks)
    continuity(engine, kicks)
    print("\n" + HEADER)
    slices(held_out, [(engine, None)])


# --- Slices --------------------------------------------------------------------------------------


def _valued(engines: list[tuple[Engine, set | None]], frame: pl.DataFrame, make) -> np.ndarray:
    """Value each row with the engine whose kickoffs left that game out."""
    out = np.zeros(frame.height)
    for engine, games in engines:
        here = np.ones(frame.height, bool) if games is None else frame["game_id"].is_in(games)
        here = np.asarray(here)
        if here.any():
            out[here] = engine.win_probability(make(frame.filter(pl.Series(here))))
    return out


def late_tries(tables: Tables) -> pl.DataFrame:
    return tables.tries.filter((pl.col("qtr") == 4) & (pl.col("half_seconds") <= 120))


def slices(tables: Tables, engines: list[tuple[Engine, set | None]]) -> None:
    first = tables.first_downs
    p = _valued(engines, first, lambda f: states(f, "first_down"))
    masks = {"Every first down": np.ones(first.height, bool)}
    masks |= {f"Quarter {q}": (first["qtr"] == q).to_numpy() for q in (1, 2, 3, 4)}
    masks["First snap after a kickoff"] = first["after_kickoff"].fill_null(False).to_numpy()
    for name, m in masks.items():
        report(name, first.filter(pl.Series(m)), p[m])
    kicks = usable_kicks(tables)
    report("Before a kickoff", kicks, _valued(engines, kicks, lambda f: states(f, "kickoff")))
    tries = late_tries(tables)
    report(
        "Before a try, last 2:00", tries, _valued(engines, tries, lambda f: states(f, "touchdown"))
    )
    after = other_side(tries, "score_diff_after")
    report("After a try, last 2:00", after, _valued(engines, after, lambda f: states(f, "kickoff")))
    report("Overtime starts", *overtime_starts(tables, engines))


def overtime_starts(tables: Tables, engines) -> tuple[pl.DataFrame, np.ndarray]:
    games = tables.games.filter("overtime").with_columns(won=pl.col("home_won"))
    return games, _valued(
        engines, games,
        lambda f: f.select("season", "playoff", "favored_by", kind=pl.lit("regulation_over"),
                           quarter=pl.lit(4), seconds_left=pl.lit(0), score_diff=pl.lit(0)),
    )  # fmt: skip


def overtime_by_rule(tables: Tables, engines) -> None:
    """The team that received first: how often the model says it wins, and how often it did."""
    games = tables.games.filter("overtime").with_columns(
        won=pl.when("home_receives").then("home_won").otherwise(1 - pl.col("home_won")),
        favored_by=pl.when("home_receives").then("favored_by").otherwise(-pl.col("favored_by")),
    )
    p = _valued(
        engines, games,
        lambda f: f.select("season", "playoff", "favored_by", kind=pl.lit("kickoff"),
                           quarter=pl.lit(5), score_diff=pl.lit(0), possession=pl.lit(1),
                           seconds_left=pl.struct("season", "playoff").map_elements(
                               lambda r: overtime_seconds(**r), pl.Int64)),
    )  # fmt: skip
    rules = np.array([overtime_rule(*r) for r in games.select("season", "playoff").iter_rows()])
    for rule in ("any_score", "fg_answer", "both_possess"):
        m = rules == rule
        rows = games.filter(pl.Series(m))
        low, high = Games(rows["game_id"]).mean_range(rows["won"].to_numpy())
        print(
            f"| {rule} | {rows.height} | {100 * p[m].mean():.1f}% "
            f"| {100 * rows['won'].mean():.1f}% ({100 * low:.0f} to {100 * high:.0f}) |"
        )


# --- Test ----------------------------------------------------------------------------------------


def crossfitted(engine: Engine, tables: Tables) -> list[tuple[Engine, set | None]]:
    """The 2024 and 2025 kickoff rules didn't exist in training. Each test game is valued with
    drive starts from the other test games: only where drives began, never who won."""
    test = tables.seasons(*TEST)
    ids = np.array(test.games["game_id"].sort().to_list())
    folds = np.array_split(np.random.default_rng(7).permutation(ids), FOLDS)
    engines = []
    for fold in folds:
        rest = test.kickoffs.filter(~pl.col("game_id").is_in(list(fold)))
        new = Kickoffs.fit(rest).normal
        kickoffs = replace(engine.kickoffs, normal={**engine.kickoffs.normal, **new})
        engines.append((with_kickoffs(engine, kickoffs), set(fold.tolist())))
    return engines


def test(tables: Tables) -> None:
    train, held_out = tables.seasons(FIRST_SEASON, TRAIN_THROUGH), tables.seasons(*TEST)
    engine = fit(train)
    engines = crossfitted(engine, tables)
    print("Test seasons 2024 and 2025\n" + HEADER)
    slices(held_out, engines)

    first = held_out.first_downs.drop_nulls(BENCHMARKS)
    won = first["won"].to_numpy()
    ours = _valued(engines, first, lambda f: states(f, "first_down"))
    print("\nAgainst nflfastR, same first downs\n" + HEADER)
    report("Ours", first, ours)
    for name in BENCHMARKS:
        report(name, first, first[name].to_numpy())
    snaps = first["after_kickoff"].fill_null(False).to_numpy()
    for name in BENCHMARKS:
        theirs = losses(first[name].to_numpy(), won)
        gap(f"Log loss, ours minus {name}", first, losses(ours, won), theirs)
        for label, m in [(f"Q{q}", (first["qtr"] == q).to_numpy()) for q in (1, 2, 3, 4)] + [
            ("after a kickoff", snaps)
        ]:
            rows = first.filter(pl.Series(m))
            gap(f"  {label}", rows, losses(ours, won)[m], theirs[m])

    print("\nKickoffs")
    whole = with_kickoffs(
        engine,
        replace(
            engine.kickoffs,
            normal={**engine.kickoffs.normal, **Kickoffs.fit(held_out.kickoffs).normal},
        ),
    )
    spread_or_average(whole, usable_kicks(held_out))
    for season in TEST:
        continuity(whole, usable_kicks(tables.seasons(season, season)))

    print("\nOvertime, every game since 1999\n" + HEADER)
    everything = [(whole, None)]
    report("Overtime starts", *overtime_starts(tables, everything))
    overtime_by_rule(tables, everything)

    print("\n1999 to 2005, each season left out of its own fit\n" + HEADER)
    old = tables.seasons(1999, 2005)

    def left_out(season: int) -> np.ndarray:
        model = fit_first_down(train.without(season).first_downs, RIDGE)
        s = inputs(old.first_downs.filter(pl.col("season") == season))
        return np.where(can_kneel_out(s), 1.0, model.predict(s))

    with ThreadPoolExecutor(3) as pool:
        p = np.concatenate(list(pool.map(left_out, range(1999, 2006))))
    report("1999 to 2005", old.first_downs, p)
    for season in range(1999, 2006):
        m = (old.first_downs["season"] == season).to_numpy()
        report(str(season), old.first_downs.filter(pl.Series(m)), p[m])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=["tune", "test"])
    stage = parser.parse_args().stage
    verify_inputs(RAW)
    tables = build_tables(load_plays(RAW, tuple(BENCHMARKS)), tuple(BENCHMARKS))
    tune(tables) if stage == "tune" else test(tables)


if __name__ == "__main__":
    main()
