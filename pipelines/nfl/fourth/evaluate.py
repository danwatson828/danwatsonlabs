"""Score the chosen fourth-down models on 2024 and 2025, once.

uv run python -m nfl.fourth.evaluate check            # the same report on 2022 and 2023
uv run python -m nfl.fourth.evaluate test             # the 2024-25 scores. Don't choose on it
uv run python -m nfl.fourth.evaluate nfl4th <folder>  # against nfl4th's published values

Results and what they mean: docs/evals/nfl-fourth-down-outcomes-v0.md
"""

import argparse
import time
from pathlib import Path

import numpy as np
import polars as pl

from nfl import build
from nfl.download import RAW, verify_inputs
from nfl.fourth import go, punt
from nfl.fourth.data import KICK_YARDS, Tables, build_tables, load_plays
from nfl.fourth.engine import FourthDown, fit, load
from nfl.fourth.field_goal import make_inputs
from nfl.fourth.search import GRID, crps
from nfl.fourth.states import STATE_FIELDS
from nfl.wp import engine as wp
from nfl.wp.data import TEST, TRAIN_THROUGH, TUNE
from nfl.wp.engine import FIRST_SEASON
from nfl.wp.evaluate import HEADER, Games, gap, losses, report

__all__ = ["STATE_FIELDS", "from_decisions"]


def from_decisions(table: pl.DataFrame) -> pl.DataFrame:
    """Rows of the decisions table as fourth-down states. Regulation only: the table doesn't say
    which overtime possession it was."""
    return table.select(
        pl.col("season", "quarter", "favored_by", "yards_to_goal", "yards_to_go", "roof"),
        pl.col("receives_second_half", "opponent_timeouts"),
        seconds_left="half_seconds_left",
        score_diff=pl.col("team_score") - pl.col("opponent_score"),
        total="total_line",
        playoff=pl.col("season_type") == "POST",
        home=pl.when("neutral_site").then(0.5).otherwise(pl.col("is_home").cast(pl.Float64)),
        timeouts="team_timeouts",
    )


def label(rows: pl.DataFrame, of: pl.Expr) -> pl.DataFrame:
    return rows.with_columns(won=of.cast(pl.Float64))


def bands(rows: pl.DataFrame, p: np.ndarray, by: np.ndarray, names: list[str]) -> None:
    won, k = rows["won"].to_numpy(), by
    print("\n| Group | Plays | Predicted | Actual (90% range) |\n| --- | ---: | ---: | --- |")
    for i, name in enumerate(names):
        m = k == i
        if m.any():
            low, high = Games(rows.filter(pl.Series(m))["game_id"]).mean_range(won[m])
            print(
                f"| {name} | {m.sum():,} | {100 * p[m].mean():.1f}% "
                f"| {100 * won[m].mean():.1f}% ({100 * low:.0f} to {100 * high:.0f}) |"
            )


def rates(train: pl.DataFrame, test: pl.DataFrame, key: str, edges: list[float]) -> np.ndarray:
    """The simple rival: the training rate for the same band."""
    at, to = (np.searchsorted(edges, t[key].to_numpy()) for t in (train, test))
    n = len(edges) + 1
    rate = np.bincount(at, train["won"].to_numpy(), n) / np.maximum(np.bincount(at, None, n), 1)
    return rate[to]


def go_report(model: FourthDown, train: Tables, test: Tables) -> None:
    fourth = pl.col("fourth") == 1
    every = label(test.goes, pl.col("success"))
    old = label(train.goes, pl.col("success"))
    p = model.go.convert.predict(go.inputs(every))
    m = every["fourth"].to_numpy() == 1
    rows = every.filter(fourth)
    print("Conversion\n" + HEADER)
    report("Fourth downs", rows, p[m])
    report("Third downs", every.filter(~fourth), p[~m])
    s = go.inputs(rows)
    for name, mask in [("Desperate fourth downs", s["desperate"] == 1), ("Other fourth downs", s["desperate"] == 0)]:  # fmt: skip  # noqa: E501
        report(name, rows.filter(pl.Series(mask)), p[m][mask])
    simple = rates(old.filter(fourth), rows, "yards_to_go", [1, 2, 3, 5, 7, 10, 15])
    report("Rate at that distance, fourth downs", rows, simple)
    won = rows["won"].to_numpy()
    gap("Log loss, ours minus the simple rate", rows, losses(p[m], won), losses(simple, won))
    edges = [1, 2, 3, 5, 8, 12]
    names = ["1 yard", "2", "3", "4 to 5", "6 to 8", "9 to 12", "13 or more"]
    bands(rows, p[m], np.searchsorted(edges, rows["yards_to_go"].to_numpy()), names)

    # Where it ends, given what happened first.
    past = go.conversions(rows)
    room = past["room"].to_numpy()
    reach = go.survival(model.go.gain, past["yards_to_go"].to_numpy(), room)
    scored = reach[np.arange(len(room)), room]
    print("\nConversions with field beyond the line: touchdown?\n" + HEADER)
    past = label(past, pl.col("scored"))
    report("Touchdown", past, scored)
    bands(past, scored, np.searchsorted([5, 10, 20, 40], room),
          ["1 to 5 yards of room", "6 to 10", "11 to 20", "21 to 40", "41 or more"])  # fmt: skip
    mean = (reach[:, 1:] * (np.arange(go.FIELD) < room[:, None])).sum(1)
    yards = past["past"].to_numpy()
    low, high = Games(past["game_id"]).mean_range(yards)
    print(f"\nYards past the line: predicted {mean.mean():.1f}, actual {yards.mean():.1f} "
          f"({low:.1f} to {high:.1f})")  # fmt: skip

    failed = rows.filter(~pl.col("success"))
    lost = failed.filter((pl.col("kept") == False) & pl.col("next_spot").is_not_null())  # noqa: E712
    guess = []
    for line, distance in lost.select("yards_to_goal", "yards_to_go").iter_rows():
        net, chance = model.go.failures.at(distance)
        spot = 100 - (line - net)
        guess.append(np.where(spot >= 100, 80, np.maximum(spot, 1)) @ chance)
    actual = lost["next_spot"].to_numpy()
    low, high = Games(lost["game_id"]).mean_range(actual)
    print(f"Other team's yards to goal after a failure: predicted {np.mean(guess):.1f}, "
          f"actual {actual.mean():.1f} ({low:.1f} to {high:.1f})")  # fmt: skip
    returned = (failed["touchdown"] == "opponent").fill_null(False)
    print(f"Failures returned for touchdowns: predicted {100 * model.go.failures.returned:.2f}%, "
          f"actual {100 * returned.mean():.2f}% ({returned.sum()} of {failed.height})")  # fmt: skip


def kick_report(model: FourthDown, train: Tables, test: Tables) -> None:
    tried = pl.col("outcome") != "first_down_penalty"
    rows = label(test.field_goals.filter(tried), pl.col("success"))
    old = label(train.field_goals.filter(tried), pl.col("success"))
    p = model.field_goal.success(make_inputs(rows))
    print("\nField goals\n" + HEADER)
    report("All", rows, p)
    indoors = rows["roof"].is_in(["dome", "closed"]).to_numpy()
    report("Indoors", rows.filter(pl.Series(indoors)), p[indoors])
    report("Outdoors or open roof", rows.filter(pl.Series(~indoors)), p[~indoors])
    long = rows["yards_to_goal"].to_numpy() + KICK_YARDS >= 50
    report("50 yards and longer", rows.filter(pl.Series(long)), p[long])
    simple = rates(old, rows, "yards_to_goal", [6, 11, 16, 21, 26, 31, 36, 41])
    report("Rate at that distance", rows, simple)
    won = rows["won"].to_numpy()
    gap("Log loss, ours minus the simple rate", rows, losses(p, won), losses(simple, won))
    yards = rows["yards_to_goal"].to_numpy() + KICK_YARDS
    names = ["Under 30 yards", "30 to 39", "40 to 44", "45 to 49", "50 to 54", "55 to 59",
             "60 or more"]  # fmt: skip
    bands(rows, p, np.searchsorted([30, 40, 45, 50, 55, 60], yards, side="right"), names)


def punt_report(model: Tables, train: Tables, test: Tables) -> None:
    rows = punt.usual(test.punts)
    line, spot = rows["yards_to_goal"].to_numpy(), rows["next_spot"].to_numpy()
    at = [model.punt.at(x) for x in line]
    back = model.punt.touchback[at]
    mean = [m.spots[i] @ m.chance[i] for m, i in zip([model.punt] * len(at), at, strict=True)]
    guess = back * punt.TOUCHBACK + (1 - back) * np.array(mean)
    print("\nPunts: where the other team starts, yards from its own goal line\n")
    print(
        "| Kicked from | Punts | Predicted | Actual (90% range) | Touchbacks, predicted | Actual |"
    )
    print("| --- | ---: | ---: | --- | ---: | ---: |")
    groups = np.searchsorted([45, 55, 65, 75, 85], line)
    names = ["Opponent's 45 or closer", "Opponent's 46 to own 45", "Own 44 to 35",
             "Own 34 to 25", "Own 24 to 15", "Inside own 15"]  # fmt: skip
    touchback = spot == punt.TOUCHBACK
    for i, name in [(None, "All"), *enumerate(names)]:
        m = np.ones(len(line), bool) if i is None else groups == i
        games = Games(rows.filter(pl.Series(m))["game_id"])
        low, high = games.mean_range(100 - spot[m])
        print(
            f"| {name} | {m.sum():,} | {100 - guess[m].mean():.1f} "
            f"| {100 - spot[m].mean():.1f} ({low:.1f} to {high:.1f}) "
            f"| {100 * back[m].mean():.1f}% | {100 * touchback[m].mean():.1f}% |"
        )

    def spread(seasons: int) -> np.ndarray:
        last = train.punts["season"].max()
        past = punt.usual(train.punts.filter(pl.col("season") > last - seasons))
        past = past.with_columns(w=pl.lit(1.0))
        found = {}
        for x in np.unique(line):
            spots, w = punt.nearby(past, max(x, punt.CLOSEST))
            n = np.bincount(np.rint(spots).astype(int), w, 100)[1:]
            found[x] = np.cumsum(n) / n.sum()
        return crps(np.stack([found[x] for x in line]), spot, GRID)

    four, eight = spread(4), spread(8)
    low, high = Games(rows["game_id"]).mean_range(four)
    print(f"\nTypical miss of the whole spread, yards: {four.mean():.2f} ({low:.2f} to {high:.2f})")
    gap("The same, four seasons minus eight", rows, four, eight)

    kicks, scored = test.punts, pl.col("touchdown").fill_null("")
    actual = {
        "blocked": pl.col("outcome").is_in(["blocked", "no_kick"]) & (scored == "")
        & ~pl.col("safety"),
        "return_touchdown": scored == "opponent",
        "muff_recovered": pl.col("kept").fill_null(False) & (pl.col("outcome") == "punted"),
        "safety": pl.col("safety") & (scored == ""),
        "first_down": pl.col("outcome") == "first_down_penalty",
    }  # fmt: skip
    where = [model.punt.at(x) for x in kicks["yards_to_goal"]]
    print("\n| Rare result | Predicted | Actual | Count |\n| --- | ---: | ---: | ---: |")
    for name, which in actual.items():
        share = model.punt.rare[where, punt.RARE.index(name)].mean()
        n = kicks.filter(which).height
        print(f"| {name} | {100 * share:.2f}% | {100 * n / kicks.height:.2f}% | {n} |")


def score(tables: Tables, through: int, seasons: tuple[int, int]) -> None:
    train, test = tables.seasons(FIRST_SEASON, through), tables.seasons(*seasons)
    start = time.perf_counter()
    model = fit(train)
    print(f"Fitted through {through} in {time.perf_counter() - start:.1f} s; scored on {seasons}\n")
    go_report(model, train, test)
    kick_report(model, train, test)
    punt_report(model, train, test)


# --- Against nfl4th ------------------------------------------------------------------------------


def against_nfl4th(folder: Path) -> None:
    """Which option each prefers on the 2024-25 fourth downs. Uses the committed models and never
    looks at results. `folder` holds nfl4th_<season>.csv, made from its published .rds files."""
    theirs = pl.concat(
        [pl.read_csv(folder / f"nfl4th_{y}.csv", infer_schema_length=None) for y in TEST]
    ).with_columns(pl.col("play_id").cast(pl.Int32))
    table = pl.read_parquet(build.OUT / "decisions.parquet").filter(
        pl.col("season").is_in(TEST)
        & (pl.col("decision_type") == "fourth_down")
        & (pl.col("quarter") <= 4)
    )
    joined = table.join(theirs, on=["game_id", "play_id"], maintain_order="left")
    print(f"{joined.height:,} of {table.height:,} regulation fourth downs in both")
    values = load().value(from_decisions(joined), wp.load())
    ours = {a: values.filter(pl.col("action") == a)["value"].to_numpy() for a in ("go", "field_goal", "punt")}  # fmt: skip  # noqa: E501
    kick = np.fmax(ours["field_goal"], ours["punt"])
    boost = 100 * (ours["go"] - kick)
    theirs_boost = joined["go_boost"].cast(pl.Float64, strict=False).to_numpy()
    ok = np.isfinite(theirs_boost) & np.isfinite(boost)
    a, b = boost[ok], theirs_boost[ok]
    print(f"Same side on go or kick: {100 * np.mean((a > 0) == (b > 0)):.1f}% of {ok.sum():,}")
    for edge in (1, 2, 4):
        m = np.abs(b) >= edge
        print(f"  where nfl4th's edge is {edge}+ points: {100 * np.mean((a > 0)[m] == (b > 0)[m]):.1f}% of {m.sum():,}")  # fmt: skip  # noqa: E501
    print(f"Gain from going, ours minus theirs, points: mean {np.mean(a - b):+.2f}, "
          f"typical size {np.mean(np.abs(a - b)):.2f}, correlation {np.corrcoef(a, b)[0, 1]:.3f}")  # fmt: skip  # noqa: E501
    print(f"Going is best: ours {100 * np.mean(a > 0):.1f}%, theirs {100 * np.mean(b > 0):.1f}%")
    for name, theirs_name in (("go", "go_wp"), ("field_goal", "fg_wp"), ("punt", "punt_wp")):
        x = 100 * ours[name]
        y = 100 * joined[theirs_name].cast(pl.Float64, strict=False).to_numpy()
        m = np.isfinite(x) & np.isfinite(y)
        print(f"  {name}: {np.mean(x[m] - y[m]):+.2f} on {m.sum():,}")
    rows = joined.filter(pl.Series(ok)).with_columns(ours=pl.Series(a), theirs=pl.Series(b))
    group = pl.when(pl.col("yards_to_go") <= 2).then(pl.lit("1-2")).when(pl.col("yards_to_go") <= 5).then(pl.lit("3-5")).otherwise(pl.lit("6+"))  # fmt: skip  # noqa: E501
    agree = (pl.col("ours") > 0) == (pl.col("theirs") > 0)
    rows = rows.with_columns(distance=group)
    for by in ("distance", "quarter"):
        print(rows.group_by(by).agg(pl.len(), agree=agree.mean(), gap=(pl.col("ours") - pl.col("theirs")).mean()).sort(by))  # fmt: skip  # noqa: E501
    show = ["game_id", "quarter", "half_seconds_left", "team_score", "opponent_score",
            "yards_to_goal", "yards_to_go", "team_timeouts", "opponent_timeouts", "ours", "theirs"]  # fmt: skip  # noqa: E501
    worst = rows.filter(~agree).with_columns(size=(pl.col("ours") - pl.col("theirs")).abs())
    with pl.Config(tbl_cols=20, tbl_rows=20, tbl_width_chars=200):
        print(worst.sort("size", descending=True).select(show).head(15))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=["check", "test", "nfl4th"])
    parser.add_argument("folder", nargs="?", type=Path)
    args = parser.parse_args()
    if args.stage == "nfl4th":
        return against_nfl4th(args.folder)
    verify_inputs(RAW)
    tables = build_tables(load_plays(RAW))
    if args.stage == "check":
        score(tables, TRAIN_THROUGH, TUNE)
    else:
        # The choices are made, so the last fit before the test may use every earlier season.
        score(tables, TUNE[1], TEST)


if __name__ == "__main__":
    main()
