"""Should overtime treat a team down 1 to 3 differently from a tied one?

    uv run python -m nfl.wp.drives    # a few minutes; writes docs/evals/nfl-overtime-drives.json

The overtime model learns how drives end from late in the fourth quarter. The first version pooled
tied teams with teams down 1 to 3, because a field goal helps both. But a tied team can punt and
live, and a team that's behind can't. The candidate lets the second group differ (`NEEDS_SCORE`).

**How the idea came up.** The shipped model was compared with 2006 to 2023 drives: teams down 1 to 3
scored more often than it says and tied teams less (docs/evals/nfl-overtime-v0.md). So this isn't a
blind test of whether they differ. It asks whether the difference learned from earlier seasons
predicts later ones.

**The rule, written before running.** Each version is fitted through 2009, 2013, 2017 and 2021, and
scored on the seasons up to the next cut, ending with 2023. Ranges are 90%, from resampling games.
The candidate replaces the first version only if all four hold:

1. On drives by teams tied or down 1 to 3 in the last 5:00, how they end is predicted better: the
   whole range of the log loss change is below zero.
2. With 2:00 to 5:00 left, the share that score is closer to the truth both for tied teams and for
   teams down 1 to 3.
3. Every other drive the model is fitted on is predicted no worse: the average log loss change is
   under 0.0005.
4. On real regular-season overtime fourth downs in the same seasons, the chance of winning given to
   the choice made isn't worse: the range of the log loss change isn't wholly above zero.

**What the first run found, and the second rule.** The split passed all four, but teams down 1 to 3
still scored 3.5 points more often than it said. The fit itself was stopping early: the solver's
tolerance was so loose that the new terms never settled, and neither had the old ones. So the second
candidate is the split with a solver that finishes. Written after that finding and before scoring
it. It ships only if

- it passes the four conditions above against the first version, and
- condition 1 also holds against both halves of the change alone: the split stopped early, and the
  pooled version finished. If only the last fails, the pooled version finished ships instead.

2024 and 2025 are scored once afterwards, through-2023 fits, and reported whatever they say. They
don't decide anything.
"""

import json
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import polars as pl
from scipy.special import softmax
from sklearn.linear_model import LogisticRegression

from nfl.fourth.engine import ACTIONS
from nfl.wp import overtime
from nfl.wp.data import SEALED_FROM
from nfl.wp.engine import FIRST_SEASON, MODEL, Engine, fit_tries
from nfl.wp.evaluate import Games, losses
from nfl.wp.kickoff import Kickoffs
from nfl.wp.overtime import ANY_SCORE, NEEDS_SCORE, NEEDS_TD, NORMAL, OUTCOMES, Drives, Overtime

CUTS = [(2009, 2010, 2013), (2013, 2014, 2017), (2017, 2018, 2021), (2021, 2022, 2023)]
AFTER = (2023, 2024, 2025)
WORSE = 0.0005
OUT = MODEL.parents[2] / "docs/evals/nfl-overtime-drives.json"
_need = overtime._need


def _pooled(rows: pl.DataFrame) -> np.ndarray:
    """The first version's groups. With no one in the new group its terms fit to zero."""
    need = _need(rows)
    return np.where(need == NEEDS_SCORE, ANY_SCORE, need)


def _loose(**_) -> LogisticRegression:
    """The first version's solver, which stopped early."""
    return LogisticRegression(C=1.0, max_iter=300, tol=1e-3)


def fit_as(first_downs: pl.DataFrame, pooled: bool, early: bool) -> Drives:
    overtime._need = _pooled if pooled else _need
    overtime.LogisticRegression = _loose if early else LogisticRegression
    try:
        return Drives.fit(first_downs)
    finally:
        overtime._need, overtime.LogisticRegression = _need, LogisticRegression


VERSIONS = {  # pooled, stopped early
    "first": (True, True), "split": (False, True), "finished": (True, False), "both": (False, False)
}  # fmt: skip


def chances(d: Drives, rows: pl.DataFrame) -> np.ndarray:
    season = np.minimum(rows["season"].to_numpy(), d.last_season).astype(float)
    x = overtime._design(
        rows["yards_to_goal"].to_numpy(), _need(rows), rows["half_seconds"].to_numpy(),
        rows["favored_by"].to_numpy(), season,
    )  # fmt: skip
    return softmax(x @ d.coef.T + d.intercept, axis=1)


_tables = None


def _load() -> None:
    global _tables
    from nfl.coaches import states
    from nfl.download import RAW
    from nfl.fourth import data as fourth
    from nfl.wp.data import build_tables

    plays = fourth.load_plays(RAW)
    d = states.decisions(plays)
    calls = d.filter(
        pl.col("quarter") > 4, pl.col("decision_type") == "fourth_down",
        pl.col("season_type") == "REG", pl.col("season") < SEALED_FROM,
    )  # fmt: skip
    last = SEALED_FROM - 1
    _tables = (
        build_tables(plays).seasons(FIRST_SEASON, last),
        fourth.build_tables(plays).seasons(FIRST_SEASON, last),
        calls,
    )


def _cut(cut: tuple[int, int, int]) -> tuple[pl.DataFrame, pl.DataFrame]:
    """Both versions' answers for the seasons after a cut: drives, then overtime fourth downs."""
    from nfl.fourth import engine as fourth
    from nfl.fourth.evaluate import from_decisions

    through, first, last = cut
    tables, fourth_tables, calls = _tables
    old, now = tables.seasons(FIRST_SEASON, through), pl.col("season").is_between(first, last)
    drives = {k: fit_as(old.first_downs, *how) for k, how in VERSIONS.items()}
    rows = tables.first_downs.filter(now, pl.col("drive_outcome").is_not_null())
    rows = rows.with_columns(need=pl.Series(_need(rows))).filter(pl.col("need") >= 0)
    ended = rows["drive_outcome"].replace_strict(OUTCOMES, range(4)).to_numpy()
    out = {}
    for name, d in drives.items():
        p = chances(d, rows)
        out[f"{name}_loss"] = -np.log(np.clip(p[np.arange(len(p)), ended], 1e-6, 1))
        out[f"{name}_scores"] = p[:, 0] + p[:, 1]
    rows = rows.select(
        "game_id", "season", "need", "half_seconds", scored=pl.Series((ended <= 1) * 1.0)
    ).with_columns(**{k: pl.Series(v) for k, v in out.items()})

    model = fourth.fit(fourth_tables.seasons(FIRST_SEASON, through))
    # Kickoff and extra-point rules change, so these two rates come from every season through the
    # last one scored. Both versions share them.
    rates = tables.seasons(FIRST_SEASON, last)
    kickoffs, tries = Kickoffs.fit(rates.kickoffs), fit_tries(rates.tries)
    some = calls.filter(now)
    chose = some["choice"].replace_strict(ACTIONS, range(3)).to_numpy()
    asked = from_decisions(some).with_columns(
        possession=some["possession"], receives_second_half=pl.lit(None, pl.Boolean)
    )
    said = {}
    for name, d in drives.items():
        win = Engine(None, kickoffs, Overtime(d, kickoffs, tries), tries, through)
        found = model.value(asked, win)
        by_choice = np.column_stack([
            found.filter(pl.col("action") == action).sort("row")["value"].to_numpy()
            for action in ACTIONS
        ])  # fmt: skip
        said[name] = by_choice[np.arange(some.height), chose]
    calls_out = some.select("game_id", "season", "won").with_columns(
        **{k: pl.Series(v) for k, v in said.items()}
    )
    return rows, calls_out


def change(rows: pl.DataFrame, a: np.ndarray, b: np.ndarray) -> dict:
    low, high = Games(rows["game_id"]).mean_range(b - a)
    return {
        "rows": rows.height, "games": rows["game_id"].n_unique(), "before": float(a.mean()),
        "after": float(b.mean()), "change": float((b - a).mean()), "low": low, "high": high,
    }  # fmt: skip


def score(parts: list[tuple[pl.DataFrame, pl.DataFrame]], a: str, b: str) -> dict:
    """Version `b` against version `a`."""
    drives, calls = (pl.concat(p) for p in zip(*parts, strict=True))

    def ends(rows: pl.DataFrame) -> dict:
        return change(rows, rows[f"{a}_loss"].to_numpy(), rows[f"{b}_loss"].to_numpy())

    def share(need: int) -> dict:
        rows = drives.filter(pl.col("need") == need, pl.col("half_seconds").is_between(120, 300))
        found = {"rows": rows.height, "scored": 100 * rows["scored"].mean()}
        for name, of in ((a, "before"), (b, "after")):
            miss = 100 * (rows["scored"] - rows[f"{name}_scores"]).to_numpy()
            low, high = Games(rows["game_id"]).mean_range(miss)
            found[of] = {"off_by": float(miss.mean()), "low": low, "high": high}
        return found

    field_goal_helps = pl.col("need").is_in([ANY_SCORE, NEEDS_SCORE])
    known = calls.filter(pl.col(a).is_not_nan() & pl.col(b).is_not_nan())
    won = known["won"].to_numpy().astype(float)
    return {
        "field_goal_helps": ends(drives.filter(field_goal_helps)),
        "tied": share(ANY_SCORE),
        "down_1_to_3": share(NEEDS_SCORE),
        "other_drives": ends(drives.filter(pl.col("need").is_in([NORMAL, NEEDS_TD]))),
        "overtime_fourth_downs": change(
            known, *(losses(known[k].to_numpy(), won) for k in (a, b))
        ),
    }  # fmt: skip


def passes(s: dict) -> dict:
    closer = [abs(s[k]["after"]["off_by"]) < abs(s[k]["before"]["off_by"])
              for k in ("tied", "down_1_to_3")]  # fmt: skip
    found = {
        "1. drives where a field goal helps": s["field_goal_helps"]["high"] < 0,
        "2. share that score, both groups": all(closer),
        "3. other drives": s["other_drives"]["change"] < WORSE,
        "4. overtime fourth downs": s["overtime_fourth_downs"]["low"] <= 0,
    }
    return found | {"all": all(found.values())}


def main() -> None:
    with ProcessPoolExecutor(3, initializer=_load) as pool:
        *chosen, after = pool.map(_cut, [*CUTS, AFTER])
    split, both = score(chosen, "first", "split"), score(chosen, "first", "both")
    alone = {k: score(chosen, k, "both")["field_goal_helps"] for k in ("split", "finished")}
    out = {
        "split_only": split | {"passes": passes(split)},
        "split_and_finished": both | {"passes": passes(both)},
        "against_each_half_alone": alone,
        "ships": passes(both)["all"] and all(v["high"] < 0 for v in alone.values()),
        "2024_2025": score([after], "first", "both"),
    }
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
