"""Turns valued decisions into grades, tests them, and writes the app's files.

The study (the tests, how much coaches differ, and docs/evals) covers the seasons the models were
fitted on. A season being played is added to the app's files by the study's rules, so it can't
change them, and an old season's score doesn't move from week to week.

`grades` is one row per decision with its three scores and its label. Everything after that is sums
by coach, season or team. The rules are in `nfl.coaches.scoring` and the methodology.
"""

import json
import re
from dataclasses import dataclass

import numpy as np
import polars as pl

from nfl import overtime_ranges
from nfl.coaches import fits, policy, scoring, states
from nfl.coaches.value import NUMBERS, OPTIONS, new_path
from nfl.ranges import app_margin, label
from nfl.wp.engine import MODEL
from nfl.wp.evaluate import Games

OUT = MODEL.parent / "gamecall" / "coaches"
EVAL = MODEL.parents[2] / "docs/evals/nfl-coach-grades.json"
KINDS = ("fourth_down", "try")
KICKS_BEFORE = 2024  # the check on small go edges uses seasons before this one
POINTS = 100
LISTED = 5  # best and most costly decisions kept for each coach


@dataclass
class Valued:
    """Every decision's numbers: from the models that missed its game, and from each refit that did
    (NaN where a refit saw the game)."""

    d: pl.DataFrame
    main: np.ndarray  # decision x NUMBERS
    refits: np.ndarray  # refit x decision x NUMBERS
    usual: np.ndarray  # decision x option
    chosen: np.ndarray

    @property
    def options(self) -> np.ndarray:
        return self.main[:, :3]


def load(d: pl.DataFrame, draws: int) -> Valued:
    main = np.full((d.height, len(NUMBERS)), np.nan)
    refits = np.full((draws, *main.shape), np.nan, np.float32)
    for name in fits.names(draws):
        with np.load(fits.OUT / f"values-{name}.npz") as f:
            rows, numbers = f["rows"], f["numbers"]
        if name.startswith("draw"):
            refits[int(name.removeprefix("draw-")), rows] = numbers
        else:
            main[rows] = numbers
    old = (d["season"] <= states.FITTED_THROUGH).to_numpy()
    path = fits.OUT / "usual.npy"
    if not path.exists():
        np.save(path, policy.usual(d.filter(pl.Series(old))))
    usual = np.load(path)
    if len(usual) != old.sum():
        raise ValueError("the working files are for other decisions")
    if not old.all():
        for name in [fits.SHIPPED, *(f"draw-{i:03}" for i in range(draws))]:
            with np.load(new_path(name)) as f:
                rows, numbers = f["rows"], f["numbers"]
            if not np.array_equal(rows, np.flatnonzero(~old)):
                raise ValueError("value the new season's decisions again")
            into = main if name == fits.SHIPPED else refits[int(name.removeprefix("draw-"))]
            into[rows] = numbers
        usual = np.concatenate([usual, np.load(fits.OUT / "new-usual.npy")])
    chosen = policy.choice(d)
    # A kick from beyond 70 yards has no value here, so neither has the decision to try one.
    can = np.isfinite(main[np.arange(d.height), chosen]) & np.isfinite(main[:, 5])
    keep = np.flatnonzero(can)
    return Valued(d[keep], main[keep], refits[:, keep], usual[keep], chosen[keep])


# --- One row per decision ------------------------------------------------------------------------


def next_score_wins(rule: str | None, possession: int | None, score_diff: int) -> bool:
    """Whether any score ends this overtime, under the rules it was played by. The app labels these
    calls and no others in overtime (docs/evals/nfl-overtime-v0.md, `warning.ts` in the engine). Its
    clock and rules are today's, but from here every rule since 1999 plays the same way."""
    return score_diff == 0 and (rule == "any_score" or (possession or 1) > 1)


def gap_margin(s: dict) -> float | None:
    """Points added to each side of a gap's range, or None where the app gives no label."""
    if s["quarter"] > 4:
        level = next_score_wins(s["overtime_rule"], s["possession"], s["score_diff"])
        return overtime_ranges.MARGIN["gap"]["next_score_wins"] if level else None
    return app_margin(s)


def labels(v: Valued) -> tuple[list[str], np.ndarray]:
    """`clear`, `close` or `none`, as the app labels them, and whether the choice was ruled out.
    No label: overtime until the next score wins, and most close games in the last 2:15."""
    names, out = [], np.zeros(v.d.height, bool)
    now = v.d.select(
        "quarter",
        "decision_type",
        "overtime_rule",
        "possession",
        seconds_left="half_seconds_left",
        score_diff=pl.col("team_score") - pl.col("opponent_score"),
    ).to_dicts()
    for i, s in enumerate(now):
        margin = gap_margin(s)
        if margin is None:
            names.append("none")
            continue
        some = v.refits[:, i, :3]
        some = some[np.isfinite(some[:, 0])].astype(float)
        _, near, _ = label(v.options[i], some, margin)
        names.append("clear" if len(near) == 1 else "close")
        out[i] = v.chosen[i] not in near
    return names, out


def season_and_kind(d: pl.DataFrame) -> np.ndarray:
    return d.select(pl.struct("season", "decision_type").rank("dense") - 1).to_series().to_numpy()


def grades(v: Valued) -> pl.DataFrame:
    """Every decision. Only those with a verdict (`counts`) go into a coach's or a team's grade: if
    the app wouldn't call it, a coach isn't marked on it."""
    names, ruled_out = labels(v)
    counts = np.array(names) != "none"
    small = scoring.without_small_edges(v.options)
    fourth = (v.d["decision_type"] == "fourth_down").to_numpy()
    group = season_and_kind(v.d)
    over = scoring.over_average(v.options, v.usual, v.chosen)
    half = scoring.with_half_edges(v.options)
    halved = scoring.over_average(np.where(fourth[:, None], half, v.options), v.usual, v.chosen)
    fewer = scoring.over_average(np.where(fourth[:, None], small, v.options), v.usual, v.chosen)
    return v.d.with_columns(
        over=scoring.centred(over, group, counts),
        over_no_small=scoring.centred(fewer, group, counts),
        over_half=scoring.centred(halved, group, counts),
        cost=scoring.given_up(v.options, v.chosen),
        luck=scoring.luck(v.main[:, 5], v.options, v.chosen),
        said=v.options[np.arange(v.d.height), v.chosen],
        best=np.nanargmax(v.options, axis=1),
        chosen=v.chosen,
        label=pl.Series(names),
        counts=counts,
        ruled_out=ruled_out,
        row=np.arange(v.d.height),
    ).with_columns(right=pl.col("best") == pl.col("chosen"))  # fmt: skip


# --- Totals --------------------------------------------------------------------------------------


def spreads(g: pl.DataFrame, score: str = "over") -> dict[str, scoring.Spread]:
    """How much coaches really differ, and how noisy a decision is, for each kind of decision."""
    out = {}
    for kind in KINDS:
        some = g.filter(pl.col("decision_type") == kind)
        first, second, _ = season_pairs(some, score, kind)
        games = some.group_by("coach", "team", "season", "game_id").agg(
            pl.col(score).sum(), n=pl.len()
        )
        group = games.select(pl.struct("coach", "team", "season").rank("dense")).to_series()
        noise = scoring.noise_variance(
            games[score].to_numpy(), games["n"].to_numpy(), group.to_numpy()
        )
        out[kind] = scoring.Spread(scoring.skill_variance(first, second), noise)
    return out


def season_pairs(g: pl.DataFrame, score: str, kind: str) -> tuple[np.ndarray, ...]:
    """A coach's average in one season and the next, with the same team."""
    each = (
        g.group_by("coach", "team", "season")
        .agg(pl.col(score).mean().alias("x"), n=pl.len())
        .filter(pl.col("n") >= scoring.ENOUGH[kind])
    )
    after = each.with_columns(season=pl.col("season") - 1)
    pairs = each.join(after, on=["coach", "team", "season"], suffix="_next").sort("coach", "season")
    return pairs["x"].to_numpy(), pairs["x_next"].to_numpy(), pairs["coach"].to_numpy()


def halves(g: pl.DataFrame, score: str, kind: str) -> tuple[np.ndarray, ...]:
    """A coach's average in a season's odd games and in its even ones."""
    each = (
        g.with_columns(half=pl.col("game_id").rank("dense").over("coach", "team", "season") % 2)
        .group_by("coach", "team", "season", "half")
        .agg(pl.col(score).mean().alias("x"), n=pl.len())
        .filter(pl.col("n") >= scoring.ENOUGH[kind] / 2)
    )
    a, b = (each.filter(pl.col("half") == h) for h in (0, 1))
    pairs = a.join(b, on=["coach", "team", "season"], suffix="_next").sort("coach", "season")
    return pairs["x"].to_numpy(), pairs["x_next"].to_numpy(), pairs["coach"].to_numpy()


def _sums(key: np.ndarray, size: int, values: np.ndarray, kind: np.ndarray) -> np.ndarray:
    return np.column_stack([np.bincount(key, values * (kind == k), size) for k in range(2)])


@dataclass
class Refits:
    """How far each refit moves each decision's scores. NaN where it saw the game."""

    over: np.ndarray  # refit x decision, all decisions
    luck: np.ndarray


def moves(v: Valued, g: pl.DataFrame) -> Refits:
    at, group = np.arange(v.d.height), season_and_kind(v.d)
    over, luck, counts = (g[k].to_numpy() for k in ("over", "luck", "counts"))
    out = Refits(np.empty(v.refits.shape[:2], np.float32), np.empty(v.refits.shape[:2], np.float32))
    for b, numbers in enumerate(v.refits.astype(float)):
        with np.errstate(invalid="ignore"):
            again = scoring.over_average(
                np.where(np.isfinite(v.options), numbers[:, :3], np.nan), v.usual, v.chosen
            )
        # `over_average` skips blanks, so say again which games this refit never saw.
        again[~np.isfinite(numbers[:, 0])] = np.nan
        out.over[b] = scoring.centred(again, group, counts) - over
        out.luck[b] = numbers[:, 5] - numbers[at, v.chosen] - luck
    return out


def shifts(moved: np.ndarray, key: np.ndarray, size: int, kind: np.ndarray) -> np.ndarray:
    """The average move per decision under each refit: refit x key x kind of decision."""
    out = np.zeros((len(moved), size, 2))
    for b, row in enumerate(moved):
        ok = np.isfinite(row)
        n = _sums(key[ok], size, np.ones(ok.sum()), kind[ok])
        total = _sums(key[ok], size, row[ok].astype(float), kind[ok])
        out[b] = np.divide(total, n, out=np.zeros_like(total), where=n > 0)
    return out


def board(
    g: pl.DataFrame, by: list[str], spread: dict, refits: Refits | None,
    score: str = "over", rate: bool = True, show_ranks: bool = True,
) -> pl.DataFrame:  # fmt: skip
    """One row per coach, coach's season or team, best first. `rate` puts scores per 160 decisions;
    otherwise they're totals. All in points."""
    keys = g.select(by).unique().sort(by).with_row_index("key")
    size = keys.height
    key = g.join(keys, on=by, how="left", maintain_order="left")["key"].to_numpy().astype(int)
    kind = (g["decision_type"] == "try").to_numpy().astype(int)
    n = _sums(key, size, np.ones(len(key)), kind)
    raw = np.divide(_sums(key, size, g[score].to_numpy(), kind), n, out=np.zeros_like(n),
                    where=n > 0)  # fmt: skip
    weight = np.column_stack([spread[k].weight(n[:, i]) for i, k in enumerate(KINDS)])
    doubt = np.column_stack([spread[k].doubt(n[:, i]) for i, k in enumerate(KINDS)])
    scale = POINTS * (scoring.SEASON / n.sum(1) if rate else np.ones(size))
    parts = n * weight * raw * scale[:, None]
    out = keys.with_columns(
        n=n.sum(1).astype(int),
        score=parts.sum(1),
        fourth=parts[:, 0],
        tries=parts[:, 1],
        raw=(n * raw).sum(1) * scale,
        total=(n * weight * raw).sum(1) * POINTS,
    )
    if refits is None:
        return out.sort("score", descending=True)
    rows = g["row"].to_numpy()
    moved = (shifts(refits.over[:, rows], key, size, kind) * n * weight).sum(2) * scale
    before = g.filter(pl.col("season") <= states.FITTED_THROUGH).select(by).unique()
    known = keys.join(before.with_columns(known=True), on=by, how="left", maintain_order="left")
    draws = scoring.likely(
        parts.sum(1), np.sqrt((n**2 * doubt**2).sum(1)) * scale, moved,
        added=known["known"].is_null().to_numpy(),
    )  # fmt: skip
    low, high = scoring.ends(draws)
    ranked = (n.sum(1) >= scoring.RANKED_FROM) & show_ranks
    place, first, last = (np.full(size, np.nan) for _ in range(3))
    if ranked.any():
        place[ranked] = scoring.ranks(parts.sum(1)[ranked])
        first[ranked], last[ranked] = scoring.ends(scoring.ranks(draws[:, ranked]))
    luck = g["luck"].to_numpy()
    lucky = np.bincount(key, luck, size)
    shift = (shifts(refits.luck[:, rows], key, size, kind) * n).sum(2)
    luck_low, luck_high = scoring.ends(lucky + shift)
    game = g.select("game_id").to_series().rank("dense").to_numpy().astype(int)
    per_game = np.unique(np.column_stack([key, game]), axis=0, return_inverse=True)
    game_luck = np.bincount(per_game[1].ravel(), luck)
    chance = np.sqrt(np.bincount(per_game[0][:, 0], game_luck**2, size))
    return out.with_columns(
        low=low, high=high,
        rank=pl.Series(place, nan_to_null=True).cast(pl.Int64),
        rank_low=pl.Series(np.floor(first), nan_to_null=True).cast(pl.Int64),
        rank_high=pl.Series(np.ceil(last), nan_to_null=True).cast(pl.Int64),
        luck=lucky * POINTS, luck_low=luck_low * POINTS, luck_high=luck_high * POINTS,
        luck_chance=chance * POINTS,  # how far from zero chance alone typically leaves this many
    ).sort("score", descending=True)  # fmt: skip


def rest(g: pl.DataFrame, by: list[str], scores: pl.DataFrame) -> pl.DataFrame:
    """Counts beside the score: clear calls, going for it, results against expectation, swing."""
    fourth, made = pl.col("decision_type") == "fourth_down", pl.col("success").fill_null(False)
    clear, choice = pl.col("label") == "clear", pl.col("choice")
    went = fourth & (choice == "go")
    kinds = {
        "go": went & (pl.col("execution") != "fake"),
        "field_goal": (choice == "field_goal") & (pl.col("outcome") != "first_down_penalty"),
        "extra_point": choice == "extra_point",
        "two_point": choice == "two_point",
    }
    calls = g.group_by(by).agg(
        clear=clear.sum(),
        clear_right=(clear & pl.col("right")).sum(),
        clear_go=(clear & fourth & (pl.col("best") == 0)).sum(),
        clear_go_right=(clear & went & (pl.col("best") == 0)).sum(),
        ruled_out=((pl.col("label") == "close") & pl.col("ruled_out")).sum(),
        fourths=fourth.sum(),
        went=went.sum(),
        went_usual=pl.col("usual_go").filter(fourth).sum(),
        **{f"{k}_tried": m.sum() for k, m in kinds.items()},
        **{f"{k}_made": (m & made).sum() for k, m in kinds.items()},
        **{f"{k}_expected": pl.col("expected").filter(m).sum() for k, m in kinds.items()},
        **{f"{k}_chance": (pl.col("expected") * (1 - pl.col("expected"))).filter(m).sum().sqrt()
           for k, m in kinds.items()},
        **{f"luck_{k}": POINTS * pl.col("luck").filter(choice == k).sum()
           for k in ("go", "field_goal", "punt")},
        luck_try=POINTS * pl.col("luck").filter(~fourth).sum(),
        years=pl.col("season").unique().sort(),
        teams=pl.col("team").unique(maintain_order=True),
    )  # fmt: skip
    played = (
        g.select(*by, "game_id", pl.col("team").alias("side"), "won")
        .unique(["game_id", "side"])
        .join(scores, left_on=["game_id", "side"], right_on=["game_id", "team"], how="left")
        .group_by(by)
        .agg(
            wins=(pl.col("won") == 1).sum(),
            losses=(pl.col("won") == 0).sum(),
            draws=(pl.col("won") == 0.5).sum(),
            swing=pl.col("swing").mean(),
            swing_close=pl.col("swing_close").mean(),
            gave_up=pl.col("gave_up").mean(),
        )
    )
    return calls.join(played, on=by)


def swings(g: pl.DataFrame) -> pl.DataFrame:
    """Each team's game: points given up by its decisions, and the decision swing, which is above
    zero when the other team gave up more. The part from calls that weren't clear is kept apart."""
    cost = POINTS * pl.col("cost")
    each = g.group_by("game_id", "team", "opponent").agg(
        gave_up=cost.sum(), close=cost.filter(pl.col("label") != "clear").sum()
    )
    other = each.select("game_id", team="opponent", theirs="gave_up", theirs_close="close")
    return each.join(other, on=["game_id", "team"], how="left").select(
        "game_id", "team", "gave_up",
        swing=pl.col("theirs").fill_null(0) - pl.col("gave_up"),
        swing_close=pl.col("theirs_close").fill_null(0) - pl.col("close"),
    )  # fmt: skip


# --- The tests -----------------------------------------------------------------------------------


def repeat_tests(g: pl.DataFrame) -> dict:
    out = {}
    for score in ("over", "luck", "clear_right"):
        some = g
        if score == "clear_right":
            some = g.filter(pl.col("label") == "clear").with_columns(
                clear_right=pl.col("right").cast(pl.Float64)
            )
        for kind in ("all", *KINDS):
            if kind == "try" and score == "clear_right":
                continue  # almost no try is a clear call
            rows = some if kind == "all" else some.filter(pl.col("decision_type") == kind)
            floor = "try" if score == "clear_right" else kind
            found = {}
            for name, split in (("next_season", season_pairs), ("odd_even", halves)):
                r = scoring.repeats(*split(rows, score, floor))
                found[name] = {**vars(r), "passes": r.passes}
            out[f"{score}/{kind}"] = found
    return out


def go_check(g: pl.DataFrame) -> list[dict]:
    """Did teams that kicked when the model preferred going win more than it said, in every season
    before 2024? The model never saw the game it's judged on. This tests the model, so calls with
    no verdict are in it."""
    some = g.filter(
        (pl.col("season") < KICKS_BEFORE)
        & (pl.col("decision_type") == "fourth_down")
        & (pl.col("quarter") <= 4)
    )
    kicked, went, prefers = pl.col("chosen") > 0, pl.col("chosen") == 0, pl.col("best") == 0
    edge = pl.col("cost")
    both = kicked & prefers
    groups = {
        "every choice": pl.lit(True),
        "went, and the model agreed": went & prefers,
        "went, and it preferred a kick": went & ~prefers,
        "kicked, and the model agreed": kicked & ~prefers,
        "kicked, and it preferred going": both,
        "same, edge under 0.5": both & (edge < 0.005),
        "same, edge 0.5 to 1.5": both & edge.is_between(0.005, 0.015, closed="left"),
        "same, edge 1.5 to 3": both & edge.is_between(0.015, 0.03, closed="left"),
        "same, edge 3 or more": both & (edge >= 0.03),
        "same, clear call": both & (pl.col("label") == "clear"),
        **{f"same, {a} to {b}": both & pl.col("season").is_between(a, b)
           for a, b in ((1999, 2005), (2006, 2011), (2012, 2017), (2018, 2023))},
    }  # fmt: skip
    out = []
    for name, m in groups.items():
        rows = some.filter(m)
        games = Games(rows["game_id"])
        row = {"group": name, "n": rows.height, "edge": POINTS * rows["cost"].mean()}
        for what, v in (("won", rows["won"] - rows["said"]), ("next", rows["luck"])):
            low, high = games.mean_range(v.to_numpy())
            row[what] = [POINTS * float(x) for x in (v.mean(), low, high)]
        out.append(row)
    return out


def stability(g: pl.DataFrame, main: pl.DataFrame) -> dict:
    """The career ranking under the other ways of scoring."""
    out, ranked = {}, main.filter(pl.col("n") >= scoring.RANKED_FROM).sort("coach")
    clear = pl.col("label") == "clear"
    ways = {
        "clear_only": g.with_columns(other=pl.when(clear).then("over").otherwise(0.0)),
        "no_small_go": g.with_columns(other=pl.col("over_no_small")),
        "half_go": g.with_columns(other=pl.col("over_half")),
    }
    for name, rows in ways.items():
        found = board(rows, ["coach"], spreads(rows, "other"), None, score="other")
        found = ranked.select("coach").join(found, on="coach", how="left", maintain_order="left")
        c = scoring.compare(ranked["score"].to_numpy(), found["score"].to_numpy())
        place = scoring.ranks(found["score"].to_numpy())
        out[name] = {
            "correlation": c.correlation, "kept": c.kept, "depends": c.depends,
            "ranks": dict(zip(ranked["coach"].to_list(), place.tolist(), strict=True)),
        }  # fmt: skip
    return out


def prepared(plays: pl.DataFrame, draws: int) -> tuple[Valued, pl.DataFrame]:
    v = load(states.decisions(plays), draws)
    g = grades(v)
    fourth = (g["decision_type"] == "fourth_down").to_numpy()
    at = np.arange(g.height)
    rate = np.where(v.chosen < 2, v.main[at, 3 + np.minimum(v.chosen, 1)], np.nan)
    return v, g.with_columns(
        usual_go=np.where(fourth, v.usual[:, 0], np.nan),
        expected=pl.Series(rate, nan_to_null=True),
        **{f"v{i}": pl.Series(v.options[:, i], nan_to_null=True) for i in range(3)},
    )


def slug(name: str) -> str:
    return re.sub(r"[^a-z]+", "-", name.lower().replace("'", "").replace(".", "")).strip("-")


# --- The app's files -----------------------------------------------------------------------------

COLUMNS = [
    "n", "score", "low", "high", "rank", "rank_low", "rank_high", "fourth", "tries", "total",
    "luck", "luck_low", "luck_high", "luck_chance", "clear", "clear_right", "clear_go",
    "clear_go_right", "ruled_out", "wins", "losses", "draws", "swing", "swing_close", "gave_up",
    "fourths", "went", "went_usual",
]  # fmt: skip
DETAIL = [f"{k}_{x}" for k in ("go", "field_goal", "extra_point", "two_point")
          for x in ("tried", "made", "expected", "chance")]  # fmt: skip
DETAIL += [f"luck_{k}" for k in ("go", "field_goal", "punt", "try")]


def _short(value):
    """Numbers as the app shows them, so the files stay small."""
    return round(value, 2) if isinstance(value, float) else value


def lines(table: pl.DataFrame, names: list[str]) -> list[dict]:
    return [{k: _short(r[k]) for k in names} for r in table.to_dicts()]


def boards(g: pl.DataFrame, refits: Refits, ranks: bool, spread: dict) -> dict[str, pl.DataFrame]:
    """The three lists: careers, single seasons and teams, each with everything beside the score."""
    swing = swings(g)
    by = {"careers": ["coach"], "seasons": ["coach", "team", "season"], "teams": ["team"]}
    return {
        name: board(g, keys, spread, refits, rate=name != "seasons", show_ranks=ranks)
        .join(rest(g, keys, swing), on=keys, how="left", maintain_order="left")
        for name, keys in by.items()
    }  # fmt: skip


def listed(g: pl.DataFrame) -> list[dict]:
    """A coach's best and most costly decisions, from clear calls only: a close call can't show
    either. Facts only; the app puts them in words."""
    clear = g.filter(pl.col("label") == "clear")
    best = clear.filter("right").sort("over", "row", descending=[True, False])
    worst = clear.filter(~pl.col("right")).sort("cost", "row", descending=[True, False])

    def facts(r: dict) -> dict:
        options = OPTIONS[r["decision_type"]]
        return {
            "game": r["game_id"], "play": r["play_id"], "season": r["season"],
            "week": r["week"], "playoffs": r["season_type"] == "POST", "team": r["team"],
            "opponent": r["opponent"], "home": r["is_home"], "neutral": r["neutral_site"],
            "quarter": r["quarter"], "seconds": r["half_seconds_left"],
            "score": [r["team_score"], r["opponent_score"]], "line": r["yards_to_goal"],
            "to_go": r["yards_to_go"], "choice": r["choice"], "outcome": r["outcome"],
            "won": r["won"], "over": _short(POINTS * r["over"]), "cost": _short(POINTS * r["cost"]),
            "options": {o: round(r[f"v{i}"], 4) for i, o in enumerate(options)
                        if r[f"v{i}"] is not None},
        }  # fmt: skip

    return {
        "best": [facts(r) for r in best.head(LISTED).to_dicts()],
        "costly": [facts(r) for r in worst.head(LISTED).to_dicts()],
    }


def league(g: pl.DataFrame) -> list[dict]:
    """How the whole league decided, season by season."""
    clear, fourth = pl.col("label") == "clear", pl.col("decision_type") == "fourth_down"
    should = clear & fourth & (pl.col("best") == 0)
    return lines(
        g.group_by("season")
        .agg(
            n=pl.len(),
            clear=clear.sum(),
            clear_right=(clear & pl.col("right")).sum(),
            clear_go=should.sum(),
            clear_go_right=(should & pl.col("right")).sum(),
            fourths=fourth.sum(),
            went=(fourth & (pl.col("chosen") == 0)).sum(),
            gave_up=POINTS * pl.col("cost").sum() / pl.struct("game_id", "team").n_unique(),
        )
        .sort("season"),
        ["season", "n", "clear", "clear_right", "clear_go", "clear_go_right", "fourths", "went",
         "gave_up"],
    )  # fmt: skip


def write(path, body) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(body, separators=(",", ":"), ensure_ascii=False) + "\n")


def main(plays: pl.DataFrame, draws: int) -> tuple[Valued, pl.DataFrame]:
    """Writes the files. Gives back every decision, with its grade."""
    v, every_call = prepared(plays, draws)
    refits, g = moves(v, every_call), every_call.filter("counts")
    studied = pl.col("season") <= states.FITTED_THROUGH
    study = states.LAST_SEASON == states.FITTED_THROUGH
    checks = None if study else json.loads(EVAL.read_text())
    tests = repeat_tests(g) if study else checks["repeats"]
    ranks = tests["over/all"]["next_season"]["passes"]
    every = {"all": g, "regular": g.filter(pl.col("season_type") == "REG")}
    found = {
        name: boards(rows, refits, ranks, spreads(rows.filter(studied)))
        for name, rows in every.items()
    }
    main_ = found["all"]
    if study:
        checks = the_study(v, every_call, g, tests, main_)
        EVAL.write_text(json.dumps(checks, indent=1, default=float) + "\n")

    steady = {
        k: {x: s[x] for x in ("correlation", "kept", "depends")}
        for k, s in checks["stability"].items()
    }
    head = {
        "through": states.LAST_SEASON, "decisions": g.height, "ranked_from": scoring.RANKED_FROM,
        "ranks": ranks, "steady": steady,
        "repeats": {k: r["next_season"] for k, r in tests.items()},
        "league": league(every_call),
    }  # fmt: skip
    if not study:
        head["week"] = int(g.filter(pl.col("season") == states.LAST_SEASON)["week"].max())
    for name, tables in found.items():
        careers = tables["careers"].with_columns(
            first=pl.col("years").list.first(), last=pl.col("years").list.last()
        )
        careers = [
            {"id": slug(r["coach"]), "coach": r["coach"], "teams": r["teams"],
             "years": [r["first"], r["last"]], **{k: _short(r[k]) for k in COLUMNS}}
            for r in careers.to_dicts()
        ]  # fmt: skip
        seasons = [
            {"id": slug(r["coach"]), **r}
            for r in lines(tables["seasons"], ["coach", "team", "season", *COLUMNS])
        ]
        teams = lines(tables["teams"], ["team", *COLUMNS])
        write(OUT / f"{name}.json", {**head, "careers": careers, "teams": teams})
        write(OUT / f"{name}-seasons.json", seasons)
    ids = {slug(c) for c in main_["careers"]["coach"]}
    if len(ids) != main_["careers"].height:
        raise ValueError("two coaches would share a page")
    for coach in main_["careers"]["coach"]:
        his = pl.col("coach") == coach
        body = {"id": slug(coach), "coach": coach}
        for name, tables in found.items():
            career = tables["careers"].filter(his)
            body[name] = (
                {
                    "career": lines(career, [*COLUMNS, *DETAIL])[0],
                    "seasons": lines(
                        tables["seasons"].filter(his).sort("season"), ["season", "team", *COLUMNS]
                    ),
                }
                if career.height
                else None
            )
        write(OUT / "coach" / f"{slug(coach)}.json", body | listed(g.filter(his)))
    return v, every_call


def the_study(
    v: Valued, every_call: pl.DataFrame, g: pl.DataFrame, tests: dict, found: dict
) -> dict:
    """What docs/evals reports."""
    return {
        "decisions": g.height,
        "games": g["game_id"].n_unique(),
        "coaches": found["careers"].height,
        "refits_per_game": np.isfinite(v.refits[:, :, 0]).sum(0).mean(),
        "labels": dict(every_call.group_by("label").len().sort("label").iter_rows()),
        "repeats": tests,
        "spreads": {k: vars(s) for k, s in spreads(g).items()},
        "stability": stability(g, found["careers"]),
        "go_check": go_check(every_call),
        "average": by_choice(g),
    }


def by_choice(g: pl.DataFrame) -> list[dict]:
    """League averages that should sit near zero: score over average, and luck by choice."""
    return (
        g.group_by("decision_type", "choice")
        .agg(n=pl.len(), over=POINTS * pl.col("over").mean(), luck=POINTS * pl.col("luck").mean())
        .sort("decision_type", "choice")
        .to_dicts()
    )
