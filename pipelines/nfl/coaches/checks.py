"""What do the coach scores measure, and do picked spots flatter going for it?

    uv run python -m nfl.coaches.checks    # under a minute, after `nfl.coaches value`

Writes docs/evals/nfl-coach-checks.json. Nothing here changes a score. Seasons before 2024 only for
anything that uses results; the coach scores themselves never use results.

**1. Is a high score just going for it more?** Seen in a first look, so this part has no pass mark:
the correlation between a coach's score and how much more than usual the coach went,
and how well a score repeats once that is taken out.

**2. Does the ranking survive if going is worth less than the model says?** The published check cuts
every edge for going in half. That mostly rescales the scores, so the order can hardly change. Here
a fixed amount comes off going everywhere: 0.5 points and 1.1 points, the two gaps found in real
games (docs/evals/nfl-coach-grades-v0.md: all plays, and clear calls). Rule, set before running,
with the limits already used there: the ranking depends on the value of going if either leaves a
rank correlation under 0.8 or fewer than 7 of the top 10.

**3. Did conversions fall as teams went more often?** The methodology (section 8) promised this
check and it was never run. If teams used to go only when they had an edge we can't see, then in
spots that were rare before 2018 and are common now, conversions should have slipped against the
model. Spots are distance by field position, outside desperate situations. Rare is under 20% before
2018; common is at least 1.5 times that share in 2018 to 2023, and 50 or more attempts in each
period. Every attempt is judged by models that missed its game. Rule, set before running: selection
shows if the 90% range of the change is wholly below zero.

**4. Do attempts nobody else would make convert more than expected?** The same idea across coaches:
attempts in spots where under 20% of the league goes, against the rest. Rule, set before running:
selection shows if the 90% range of the difference is wholly above zero. The split by distance was
added after seeing that result.
"""

import json
from statistics import NormalDist

import numpy as np
import polars as pl

from nfl.coaches import report, scoring
from nfl.fourth.go import desperate
from nfl.wp.engine import MODEL
from nfl.wp.evaluate import Games

OUT = MODEL.parents[2] / "docs/evals/nfl-coach-checks.json"
NORMAL = NormalDist()
KINDS = report.KINDS
OFF = (0.25, 0.5, 1.1, 2.0)  # points taken off going
JUDGED = (0.5, 1.1)
BEFORE, THROUGH = 2018, 2023
RARE, GREW, ENOUGH = 0.2, 1.5, 50
DISTANCE, FIELD = [1, 2, 3, 5, 8, 12], [5, 20, 35, 50, 65, 80]


# --- 1. Going more -------------------------------------------------------------------------------


def what_repeats(g: pl.DataFrame) -> dict:
    """Coach seasons with enough fourth downs: the raw score, and going more than usual."""
    fourth = g.filter(pl.col("decision_type") == "fourth_down").with_columns(
        more=(pl.col("chosen") == 0).cast(pl.Float64) - pl.col("usual_go")
    )
    each = (
        fourth.group_by("coach", "team", "season")
        .agg(pl.col("over", "more").mean(), n=pl.len())
        .filter(pl.col("n") >= scoring.ENOUGH["fourth_down"])
        .sort("coach", "season", "team")
    )
    over, more = each["over"].to_numpy(), each["more"].to_numpy()
    each = each.with_columns(rest=pl.Series(over - np.polyval(np.polyfit(more, over, 1), more)))
    after = each.with_columns(season=pl.col("season") - 1)
    pairs = each.join(after, on=["coach", "team", "season"], suffix="_next").sort("coach", "season")
    who = pairs["coach"].to_numpy()
    apart = {}
    for years in range(1, 9):
        later = each.with_columns(season=pl.col("season") - years)
        both = each.join(later, on=["coach", "team", "season"], suffix="_next").sort(
            "coach", "season"
        )
        columns = (both[c].to_numpy() for c in ("over", "over_next", "coach"))
        apart[str(years)] = vars(scoring.repeats(*columns))
    return {
        "years_apart": apart,
        "seasons": each.height,
        "score_and_going_more": float(np.corrcoef(over, more)[0, 1]),
        "repeats": {
            k: vars(scoring.repeats(pairs[k].to_numpy(), pairs[f"{k}_next"].to_numpy(), who))
            for k in ("over", "more", "rest")
        },
    }


def wrong_side() -> dict:
    """Of the coaches published as clearly above or below average, how many should be on the wrong
    side, reading each published range as a normal spread."""
    careers = json.loads((report.OUT / "all.json").read_text())["careers"]
    clear = [c for c in careers if c["n"] >= scoring.RANKED_FROM and c["low"] * c["high"] > 0]
    z = NORMAL.inv_cdf((1 + scoring.SHARE) / 2)
    chances = [NORMAL.cdf(-z * abs(c["low"] + c["high"]) / (c["high"] - c["low"])) for c in clear]
    return {"called": len(clear), "expected_wrong": sum(chances)}


# --- 2. Going is worth less ----------------------------------------------------------------------


def less_for_going(values: np.ndarray, fourth: np.ndarray, points: float) -> np.ndarray:
    out = values.copy()
    out[fourth, 0] -= points / report.POINTS
    return out


def with_unlabelled(v: report.Valued, g: pl.DataFrame) -> dict:
    """What leaving out the calls the app won't label (overtime until the next score wins, and the
    last 2:15 of close games) changed: the ranking now, against the one if they still counted. `g`
    has every call."""
    none, group = pl.col("label") == "none", report.season_and_kind(v.d)
    over = scoring.over_average(v.options, v.usual, v.chosen)
    every = g.with_columns(over=scoring.centred(over, group, np.ones(len(over), bool)))
    rows = {"before": every, "after": g.filter("counts")}
    found = {k: report.board(r, ["coach"], report.spreads(r), None) for k, r in rows.items()}
    ranked = {k: f.filter(pl.col("n") >= scoring.RANKED_FROM) for k, f in found.items()}
    both = ranked["before"].join(ranked["after"], on="coach", suffix="_after").sort("coach")
    a, b = both["score"].to_numpy(), both["score_after"].to_numpy()
    c, first, second = scoring.compare(a, b), scoring.ranks(a), scoring.ranks(b)
    moved = np.abs(first - second)
    top = moved.argsort(kind="stable")[::-1][:5]
    belichick = both["coach"].to_list().index("Bill Belichick")
    fourth, square = every.filter(pl.col("decision_type") == "fourth_down"), pl.col("over") ** 2
    kinds = {"all": KINDS, "fourth_down": KINDS[:1]}
    return {
        "calls": g.filter(none).height, "share_of_calls": g.select(none.mean()).item(),
        "share_of_spread": fourth.select(square.filter(none).sum() / square.sum()).item(),
        "ranked": {k: r.height for k, r in ranked.items()},
        "correlation": c.correlation, "kept": c.kept, "depends": c.depends,
        "typical_move": float(np.median(moved)), "average_move": float(moved.mean()),
        "largest_move": int(moved.max()),
        "moved_most": [[both["coach"][int(i)], int(first[i]), int(second[i])] for i in top],
        "belichick": [int(first[belichick]), int(second[belichick])],
        "repeats": {
            name: {
                k: vars(scoring.repeats(*report.season_pairs(
                    r.filter(pl.col("decision_type").is_in(some)), "over", name)))
                for k, r in rows.items()
            }
            for name, some in kinds.items()
        },
    }  # fmt: skip


def ranking(v: report.Valued, g: pl.DataFrame) -> dict:
    fourth, group = (v.d["decision_type"] == "fourth_down").to_numpy(), report.season_and_kind(v.d)

    def scores(values: np.ndarray) -> pl.DataFrame:
        over = scoring.centred(
            scoring.over_average(values, v.usual, v.chosen), group, g["counts"].to_numpy()
        )
        rows = g.with_columns(over=pl.Series(over)).filter("counts")
        found = report.board(rows, ["coach"], report.spreads(rows), None)
        return found.filter(pl.col("n") >= scoring.RANKED_FROM).sort("coach")

    main, out = scores(v.options), {}
    for points in OFF:
        other = scores(less_for_going(v.options, fourth, points))
        c = scoring.compare(main["score"].to_numpy(), other["score"].to_numpy())
        top = other.sort("score", descending=True)["coach"].head(5).to_list()
        out[str(points)] = {"correlation": c.correlation, "kept": c.kept, "depends": c.depends,
                            "top": top}  # fmt: skip
    return {"off": out, "depends": any(out[str(p)]["depends"] for p in JUDGED)}


# --- 3 and 4. Picked spots -----------------------------------------------------------------------


def difference(rows: pl.DataFrame, side: pl.Series, seed: int = 5) -> dict:
    """Conversions beyond the model's, where `side` is true less where it's false, in points, with a
    90% range from resampling games."""
    extra = 100 * (rows["success"].cast(pl.Float64) - rows["expected"]).to_numpy()
    side = side.to_numpy()
    k = np.unique(rows["game_id"].to_numpy(), return_inverse=True)[1]
    size = k.max() + 1
    parts = [(np.bincount(k[m], extra[m], size), np.bincount(k[m], minlength=size))
             for m in (side, ~side)]  # fmt: skip
    rng = np.random.default_rng(seed)
    w = np.array([np.bincount(rng.integers(0, size, size), minlength=size) for _ in range(2000)])
    a, b = ((w @ total) / (w @ n) for total, n in parts)
    low, high = np.quantile(a - b, [0.05, 0.95])
    return {
        "change": float(extra[side].mean() - extra[~side].mean()),
        "low": float(low), "high": float(high),
        "attempts": [int(side.sum()), int((~side).sum())],
        "beyond_model": [float(extra[side].mean()), float(extra[~side].mean())],
    }  # fmt: skip


def picked(g: pl.DataFrame) -> dict:
    d = g.filter(
        (pl.col("decision_type") == "fourth_down")
        & (pl.col("season") <= THROUGH)
        & (pl.col("quarter") <= 4)
    )
    diff = (d["team_score"] - d["opponent_score"]).to_numpy()
    lost = desperate(d["quarter"].to_numpy(), diff, d["half_seconds_left"].to_numpy())
    now, went = pl.col("season") >= BEFORE, pl.col("chosen") == 0
    d = d.filter(pl.Series(lost == 0)).with_columns(
        a=pl.Series(np.searchsorted(DISTANCE, d["yards_to_go"].to_numpy())[lost == 0]),
        b=pl.Series(np.searchsorted(FIELD, d["yards_to_goal"].to_numpy())[lost == 0]),
    )
    tried = went & (pl.col("execution") != "fake") & pl.col("success").is_not_null()
    spots = d.group_by("a", "b").agg(
        before=went.filter(~now).mean(), after=went.filter(now).mean(),
        n_before=(tried & ~now).sum(), n_after=(tried & now).sum(),
    ).filter(
        (pl.col("before") < RARE) & (pl.col("after") >= GREW * pl.col("before"))
        & (pl.col("n_before") >= ENOUGH) & (pl.col("n_after") >= ENOUGH)
    )  # fmt: skip
    tries = d.filter(tried)
    grew = tries.join(spots, on=["a", "b"], how="semi")
    inside = d.join(spots, on=["a", "b"], how="semi")
    over_time = difference(grew, grew["season"] >= BEFORE)
    unusual = difference(tries, tries["usual_go"] < RARE)
    bands = []
    for lo, hi in ((0, 0.1), (0.1, 0.2), (0.2, 0.4), (0.4, 0.6), (0.6, 1.01)):
        some = tries.filter(pl.col("usual_go").is_between(lo, hi, closed="left"))
        extra = 100 * (some["success"].cast(pl.Float64) - some["expected"]).to_numpy()
        low, high = Games(some["game_id"]).mean_range(extra)
        bands.append({"usual_go": [lo, min(hi, 1)], "attempts": some.height,
                      "beyond_model": [float(extra.mean()), float(low), float(high)]})  # fmt: skip
    by_distance = {}
    for name, (lo, hi) in {"1": (1, 1), "2 or 3": (2, 3), "4 to 6": (4, 6), "7+": (7, 99)}.items():
        some = tries.filter(pl.col("yards_to_go").is_between(lo, hi))
        by_distance[name] = difference(some, some["usual_go"] < RARE)
    return {
        "over_time": over_time | {
            "spots": spots.height,
            "went": [inside.filter(~now).select(went.mean()).item(),
                     inside.filter(now).select(went.mean()).item()],
            "selection_shows": over_time["high"] < 0,
        },
        "unusual": unusual | {"selection_shows": unusual["low"] > 0, "bands": bands,
                    "by_distance": by_distance},
    }  # fmt: skip


def main() -> None:
    from nfl.coaches.__main__ import DRAWS
    from nfl.download import RAW
    from nfl.fourth.data import load_plays

    v, g = report.prepared(load_plays(RAW), DRAWS)
    out = {
        "what_repeats": what_repeats(g.filter("counts")),
        "clearly_apart": wrong_side(),
        "ranking": ranking(v, g),
        "unlabelled": with_unlabelled(v, g),
        "picked_spots": picked(g),
    }
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
