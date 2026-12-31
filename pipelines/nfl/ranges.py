"""Do the 90% ranges hold the truth 90% of the time? Tested on simulated seasons.

    uv run python -m nfl.ranges truth        # the true odds of 400 real situations, ~15 minutes
    uv run python -m nfl.ranges run 12       # 12 histories, each fitted 40 times, over an hour
    uv run python -m nfl.ranges margins      # the model-error margins, from half the situations
    uv run python -m nfl.ranges report       # writes docs/evals/nfl-range-coverage.json

Each history is 27 seasons played by `nfl.simulate` on the real schedule. The models are fitted on
it once, then again on 39 resampled sets of its games, exactly as the app's ranges are made
(`nfl.draws`). With 39 refits the 2nd and 38th in order bound a 90% range with no rounding.

Results go to the git-ignored raw folder as they finish, so a run can stop and pick up again.
"""

import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from dataclasses import fields

import numpy as np
import polars as pl

from nfl.wp.engine import MODEL

SEED = 2027
SHARE, FLOOR = 0.9, 0.005  # as in packages/gamecall-engine/src/summary.ts
REFITS = 39
FOURTHS, TRIES = 300, 100  # half from the fourth quarter, where answers differ most
PLAYS = 200_000  # games played out per choice, for the truth
WORKERS, THREADS = 4, 2
SEASON = 2025  # whose rules the situations are valued under
CHOICES = {"fourth_down": ("go", "field_goal", "punt"), "touchdown": ("kick_one", "go_two")}
# Points added to each side of a range for model error, which refits can't show. It shrinks as a
# game is decided. Set by `margins()` on half the situations; summary.ts has the same numbers.
MARGIN = {
    "gap": {"earlier": 0.5, "fourth_quarter": 1.2, "late_and_close": 6.7},
    "win": {"earlier": 1.3, "fourth_quarter": 1.5, "late_and_close": 5.9},
}
OUT = MODEL.parents[2] / "docs/evals/nfl-range-coverage.json"


def folder():
    from nfl.download import RAW

    path = RAW / ".ranges"
    path.mkdir(exist_ok=True)
    return path


def situations() -> list[dict]:
    """Real spots coaches faced in 2018 to 2023, within two scores, under 2025 rules."""
    d = pl.read_parquet(MODEL.parent / "decisions.parquet").filter(
        pl.col("season").is_between(2018, 2023)
        & (pl.col("quarter") <= 4)
        & ((pl.col("team_score") - pl.col("opponent_score")).abs() <= 14)
        & (pl.col("season_type") == "REG")
        & (pl.col("half_seconds_left") > 10)
        & pl.col("favored_by").is_not_null()
        & pl.col("total_line").is_not_null()
    )
    rows = []
    for kind, name, n in (("fourth_down", "fourth_down", FOURTHS), ("touchdown", "try", TRIES)):
        some = d.filter(pl.col("decision_type") == name).sort("game_id", "play_id")
        # The first half and the third quarter hardly change from one spot to the next.
        for late, share in ((True, 0.5), (False, 0.5)):
            pool = some.filter((pl.col("quarter") == 4) == late)
            for r in pool.sample(round(n * share), seed=SEED).to_dicts():
                rows.append(
                    {
                        "kind": kind, "season": SEASON, "quarter": r["quarter"],
                        "seconds_left": float(r["half_seconds_left"]),
                        "score_diff": r["team_score"] - r["opponent_score"],
                        "favored_by": r["favored_by"], "total": r["total_line"],
                        "yards_to_goal": r["yards_to_goal"], "yards_to_go": r["yards_to_go"],
                        "roof": r["roof"] or "outdoors",
                        "home": 0.5 if r["neutral_site"] else float(r["is_home"]),
                        "timeouts": r["team_timeouts"], "opponent_timeouts": r["opponent_timeouts"],
                        "receives_second_half": bool(r["receives_second_half"])
                        if r["quarter"] <= 2 else None,
                    }
                )  # fmt: skip
    return rows


def legal(s: dict) -> list[str]:
    from nfl.simulate import LONGEST_KICK

    return [
        c for c in CHOICES[s["kind"]] if c != "field_goal" or s["yards_to_goal"] <= LONGEST_KICK
    ]


# --- The truth -----------------------------------------------------------------------------------


def _truth(job: tuple[int, int]) -> tuple[int, int, float, float]:
    from nfl.simulate import World, true_chance

    row, choice = job
    s = situations()[row]
    if s["kind"] == "touchdown":
        # The decisions table has the score before the try, with the six points in.
        s = {**s, "yards_to_goal": 2, "yards_to_go": 2}
    rng = np.random.default_rng([SEED, 1, row, choice])
    return row, choice, *true_chance(World.shipped(), s, choice, PLAYS, rng)


def truth() -> None:
    rows = situations()
    jobs = [(i, CHOICES[s["kind"]].index(c)) for i, s in enumerate(rows) for c in legal(s)]
    out: list[dict] = [{"state": s, "win": {}, "error": {}} for s in rows]
    with ProcessPoolExecutor(2 * WORKERS) as pool:
        for i, choice, mean, error in pool.map(_truth, jobs, chunksize=4):
            name = CHOICES[rows[i]["kind"]][choice]
            out[i]["win"][name], out[i]["error"][name] = mean, error
    (folder() / "truth.json").write_text(json.dumps(out))
    print("largest standard error", max(max(r["error"].values()) for r in out))


# --- The fits ------------------------------------------------------------------------------------


def values(wp_model, fourth_model, rows: list[dict]) -> np.ndarray:
    """The chance of winning, by situation and choice. NaN where a choice isn't legal."""
    from nfl.fourth.states import Fourth
    from nfl.wp import engine as wp

    out = np.full((len(rows), 3), np.nan)
    fourths = [i for i, r in enumerate(rows) if r["kind"] == "fourth_down"]
    names = {f.name for f in fields(Fourth)}
    states = [Fourth(**{k: v for k, v in rows[i].items() if k in names}) for i in fourths]
    found = fourth_model.value(states, wp_model)
    for j, action in enumerate(CHOICES["fourth_down"]):
        got = found.filter(pl.col("action") == action).sort("row")["value"]
        out[fourths, j] = got.cast(pl.Float64).fill_null(np.nan).to_numpy()

    tries = [i for i, r in enumerate(rows) if r["kind"] == "touchdown"]
    names = {f.name for f in fields(wp.State)} - {"yards_to_goal"}
    frame = pl.DataFrame(
        [{k: v for k, v in rows[i].items() if k in names} for i in tries], infer_schema_length=None
    )
    s = wp._checked(frame)
    none, one, two = (wp_model._then_kick_off(s, p) for p in (0, 1, 2))
    made, good = wp_model._made(s), wp_model.tries.two_point
    out[tries, 0], out[tries, 1] = (
        made * one + (1 - made) * none,
        good * two + (1 - good) * none,
    )
    return out


def _history(number: int) -> int:
    """One simulated history: the main fit, then the refits. Skips what is already saved."""
    from nfl.draws import resample
    from nfl.fourth import engine as fourth
    from nfl.simulate import World, schedule, season_tables
    from nfl.wp import engine as wp

    path = folder() / f"history-{number:03}.npy"
    if path.exists():
        return number
    games, rows = schedule(), situations()
    rng = np.random.default_rng([SEED, 2, number])
    wp_tables, fourth_tables = season_tables(World.shipped(), games, rng)
    ids = games["game_id"].to_list()
    out = []
    for refit in range(REFITS + 1):
        draws = resample(ids, refit - 1, seed=SEED + 1 + number) if refit else None
        out.append(values(wp.fit(wp_tables, draws), fourth.fit(fourth_tables, draws), rows))
    np.save(path, np.array(out))
    return number


def run(count: int) -> None:
    start = time.time()
    with ProcessPoolExecutor(WORKERS) as pool:
        for done in pool.map(_history, range(count)):
            print(f"history {done}, {(time.time() - start) / 60:.0f} minutes", flush=True)


# --- The report ----------------------------------------------------------------------------------


def joint(refits: np.ndarray, share: float = SHARE) -> tuple[np.ndarray, np.ndarray]:
    """Ranges for several gaps that all hold together `share` of the time. `refits` is refit x gap.
    The same as `jointRanges` in packages/gamecall-engine/src/summary.ts.

    Refits are counted in from each end. With n of them, the k-th from an end has k/(n+1) of the
    chance beyond it. Every range is cut at the same k: the largest that still keeps `share` of the
    refits inside all the ranges at once. For one gap that's the ordinary range."""
    n = len(refits)
    ordered = np.sort(refits, axis=0)
    columns = range(refits.shape[1])
    first = np.array([np.searchsorted(ordered[:, c], refits[:, c], "left") + 1 for c in columns])
    last = np.array([np.searchsorted(ordered[:, c], refits[:, c], "right") for c in columns])
    depth = np.minimum(np.minimum(last, n + 1 - first), (n + 1) / 2).min(0)

    def inside(k: int) -> float:
        return ((depth > k).sum() + 1) / (n + 1)

    k = 1
    while k + 1 <= (n + 1) / 2 and inside(k + 1) >= share:
        k += 1
    part = 0.0
    if inside(k) > share:
        part = (inside(k) - share) / (inside(k) - inside(k + 1))
    low = ordered[k - 1] + part * (ordered[k] - ordered[k - 1])
    high = ordered[n - k] + part * (ordered[n - k - 1] - ordered[n - k])
    return low, high


def each(refits: np.ndarray, share: float = SHARE) -> tuple[np.ndarray, np.ndarray]:
    """One range at a time, for refits along axis 1."""
    q = np.array([(1 - share) / 2, (1 + share) / 2])
    # "weibull" is numpy's name for counting the k-th of n as k/(n+1).
    low, high = np.quantile(refits, q, axis=1, method="weibull")
    return low, high


def part_of_game(s: dict) -> str:
    """Model error grows late in one-score games, so they get their own margin."""
    if s["quarter"] < 4:
        return "earlier"
    close = abs(s["score_diff"]) <= 8 and s["seconds_left"] <= 300
    return "late_and_close" if close or s["quarter"] > 4 else "fourth_quarter"


# The last 1:30 of one-score games, where the ranges passed (docs/evals/nfl-late-final-v0.md).
# `marginFor` in summary.ts has the same numbers.
LATE_MARGIN = {
    "level_or_ahead": {"win": 3.3, "gap": 4.8},
    "down_a_field_goal": {"win": 5.1, "gap": 5.7},
}


def late_kind(s: dict) -> str | None:
    """`lateKind` in packages/gamecall-engine/src/warning.ts: late fourth downs that get a label."""
    late = s["quarter"] == 4 and s["seconds_left"] <= 90
    if not late or s["decision_type"] != "fourth_down" or not -3 <= s["score_diff"] <= 8:
        return None
    return "level_or_ahead" if s["score_diff"] >= 0 else "down_a_field_goal"


def app_margin(s: dict) -> float | None:
    """Points added to each side of a gap's range in regulation, as the app does it. None where the
    app gives no label: most one-score games in the last 2:15."""
    if kind := late_kind(s):
        return LATE_MARGIN[kind]["gap"]
    if s["quarter"] == 4 and s["seconds_left"] <= 135 and abs(s["score_diff"]) <= 8:
        return None
    return MARGIN["gap"][part_of_game(s)]


def undecided(win: np.ndarray) -> np.ndarray:
    """1 for an even game, 0 for a decided one."""
    return 2 * np.sqrt(np.clip(win * (1 - win), 1e-9, None))


def label(main: np.ndarray, refits: np.ndarray, margin: float = 0) -> tuple[int, list[int], tuple]:
    """The clear or close rule: the best option, the options in contention, and the joint ranges
    for the best minus each rival. An option that isn't legal is NaN. `margin` is in points."""
    options = [k for k in range(len(main)) if np.isfinite(main[k])]
    best = max(options, key=lambda k: main[k])
    rivals = [k for k in options if k != best]
    low, high = joint(refits[:, [best]] - refits[:, rivals])
    more = margin / 100 * undecided(main[options]).max()
    low, high = low - more, high + more
    near = [k for k, lo in zip(rivals, low, strict=True) if lo <= 0 or main[best] - main[k] < FLOOR]
    return best, [best, *near], (rivals, low, high)


def gaps(values: np.ndarray, rows: list[dict]) -> tuple[np.ndarray, list[tuple[int, int, int]]]:
    """Every pair of legal choices, as first minus second. `values` ends in situation x choice."""
    pairs = []
    for i, r in enumerate(rows):
        options = [k for k, c in enumerate(CHOICES[r["kind"]]) if c in legal(r)]
        pairs += [(i, a, b) for a, b in ((0, 1), (0, 2), (1, 2)) if a in options and b in options]
    i, a, b = np.array(pairs).T
    return values[..., i, a] - values[..., i, b], pairs


def held(low: np.ndarray, high: np.ndarray, true: np.ndarray, at: np.ndarray | None = None) -> dict:
    """The share of ranges holding the truth, with a 90% range from resampling the histories and the
    situations. Arrays are history x range; `at` says which situation each range is from."""
    at = np.arange(len(true)) if at is None else np.unique(at, return_inverse=True)[1]
    return _share(((low <= true) & (true <= high)).astype(float), at)


def _share(ok: np.ndarray, at: np.ndarray) -> dict:
    count = np.bincount(at)
    sums = np.array([np.bincount(at, row) for row in ok])  # history x situation
    rng, n, shares = np.random.default_rng(SEED), len(count), []
    for _ in range(2000):
        h, s = rng.integers(0, len(ok), len(ok)), rng.integers(0, n, n)
        shares.append(sums[h][:, s].sum() / (len(ok) * count[s].sum()))
    spread = np.quantile(shares, [0.05, 0.95])
    return {"held": ok.mean(), "low": spread[0], "high": spread[1], "situations": n}


def widening(main: np.ndarray, low: np.ndarray, high: np.ndarray, true: np.ndarray) -> float:
    """How much longer, on both sides of the main fit, the ranges must be to hold 90%."""
    reach = np.where(true > main, high - main, main - low)
    return float(np.quantile(np.abs(true - main) / np.maximum(reach, 1e-9), 0.9))


def results() -> tuple[list[dict], np.ndarray, np.ndarray]:
    """The situations, their true chances, and every fit: history x fit x situation x choice."""
    rows = situations()
    known = json.loads((folder() / "truth.json").read_text())
    if [r["state"] for r in known] != rows:
        raise SystemExit("The truth is for other situations. Run it again.")
    true = np.full((len(rows), 3), np.nan)
    for i, r in enumerate(known):
        for name, p in r["win"].items():
            true[i, CHOICES[rows[i]["kind"]].index(name)] = p
    every = np.array([np.load(f) for f in sorted(folder().glob("history-*.npy"))])
    every[..., ~np.isfinite(true)] = np.nan
    return rows, true, every


def margins(rows: list[dict], true: np.ndarray, every: np.ndarray) -> dict:
    """The smallest margins that make 90% hold: every gap of a call at once, and each chance of
    winning. Set on the even-numbered situations. The odd ones are left to check them."""
    need: dict[str, dict[str, list]] = {k: {p: [] for p in MARGIN[k]} for k in MARGIN}
    for fits in every:
        for i in range(0, len(rows), 2):
            part, m, ok = part_of_game(rows[i]), fits[0, i], np.isfinite(fits[0, i])
            best, _, (rivals, low, high) = label(m, fits[1:, i])
            t = true[i, best] - true[i, rivals]
            miss = np.maximum(low - t, t - high).max() / undecided(m[ok]).max()
            need["gap"][part].append(100 * miss)
            low, high = (side[0] for side in each(fits[1:, i][None][..., ok]))
            miss = np.maximum(low - true[i, ok], true[i, ok] - high) / undecided(m[ok])
            need["win"][part].extend(100 * miss)
    return {
        k: {p: round(max(0.0, float(np.quantile(v, SHARE))), 1) for p, v in parts.items()}
        for k, parts in need.items()
    }


def report() -> dict:
    rows, true, every = results()
    refits = every[:, 1:]
    out = {"histories": len(every), "refits": refits.shape[1], "situations": len(rows)}
    legal_now = np.isfinite(true)
    (gap, pairs), true_gap = gaps(every, rows), gaps(true, rows)[0]
    part = np.array([part_of_game(r) for r in rows])
    fourth = np.array([r["kind"] == "fourth_down" for r in rows])
    kinds = {
        "win": (every[..., legal_now], true[legal_now], np.nonzero(legal_now)[0]),
        "gap": (gap, true_gap, np.array([p[0] for p in pairs])),
    }
    for name, (v, t, at) in kinds.items():
        m, r = v[:, 0], v[:, 1:]
        low, high = each(r)
        some = {"all": at >= 0, "fourth_down": fourth[at], "touchdown": ~fourth[at]}
        some |= {p: part[at] == p for p in MARGIN["gap"]}
        out[name] = {k: held(low[:, w], high[:, w], t[w], at[w]) for k, w in some.items()} | {
            "plain_percentiles": held(*np.quantile(r, [0.05, 0.95], axis=1), t, at),
            "widening": widening(m, low, high, t),
            "points_long": 100 * float((high - low).mean()),
            # Do misses come from noise the refits don't show, or from the same error every time?
            "spread_between_histories": 100 * float(np.sqrt(m.var(0, ddof=1).mean())),
            "spread_between_refits": 100 * float(np.sqrt(r.var(1, ddof=1).mean())),
            "steady_error": 100 * float(np.sqrt(((m.mean(0) - t) ** 2).mean())),
            "worst_steady_error": 100 * float(np.abs(m.mean(0) - t).max()),
        }
    out["margins"] = margins(rows, true, every)
    out["before"] = _calls(rows, true, every, corrected=False)
    out["after"] = _calls(rows, true, every, corrected=True)
    return out


def _calls(rows: list[dict], true: np.ndarray, every: np.ndarray, corrected: bool) -> dict:
    """What the app would show, on the odd-numbered situations no margin was set on."""
    odd = [i for i in range(len(rows)) if i % 2]
    part = {i: part_of_game(rows[i]) for i in odd}
    calls: dict[str, list] = {}
    for h, fits in enumerate(every):
        for i in odd:
            margin = {k: MARGIN[k][part[i]] if corrected else 0.0 for k in MARGIN}
            m = fits[0, i]
            best, near, (rivals, low, high) = label(m, fits[1:, i], margin["gap"])
            truly = int(np.nanargmax(true[i]))
            t = true[i, best] - true[i, rivals]
            ok = np.isfinite(m)
            win_low, win_high = (side[0] for side in each(fits[1:, i][None][..., ok]))
            more = margin["win"] / 100 * undecided(m[ok])
            s = rows[i]
            row = {
                "history": h, "row": i, "part": part[i],
                "clear": len(near) == 1, "right": best == truly,
                "cost": 100 * (true[i, truly] - true[i, best]), "contains": truly in near,
                "gaps_held": bool(((low <= t) & (t <= high)).all()),
                "wins_held": float(
                    ((win_low - more <= true[i, ok]) & (true[i, ok] <= win_high + more)).mean()
                ),
                "gap_points_long": 100 * (high - low).mean(),
                "win_points_long": 100 * (win_high - win_low + 2 * more).mean(),
                "warned": s["quarter"] == 4 and s["seconds_left"] <= 120
                and abs(s["score_diff"]) <= 8,
            }  # fmt: skip
            for k, v in row.items():
                calls.setdefault(k, []).append(v)
    d = pl.DataFrame(calls)
    parts = {"all": d} | {p: d.filter(pl.col("part") == p) for p in MARGIN["gap"]}
    parts["fourth_down"] = d.filter(pl.col("row") < FOURTHS)
    parts["touchdown"] = d.filter(pl.col("row") >= FOURTHS)
    parts["without_warned"] = d.filter(~pl.col("warned"))
    return {k: _summary(v) for k, v in parts.items()}


def _summary(d: pl.DataFrame) -> dict:
    clear, close = d.filter("clear"), d.filter(~pl.col("clear"))
    out = {}
    for name in ("gaps_held", "wins_held"):
        ok = d.sort("history", "row")[name].to_numpy().reshape(d["history"].n_unique(), -1)
        out[name] = _share(ok.astype(float), np.arange(ok.shape[1]))
    return out | {
        "gap_points_long": d["gap_points_long"].mean(),
        "win_points_long": d["win_points_long"].mean(),
        "clear_share": clear.height / d.height,
        "right_when_clear": clear["right"].mean(),
        "cost_when_clear": clear["cost"].mean(),
        "worst_cost_when_clear": clear["cost"].max(),
        "best_in_contention_when_close": close["contains"].mean(),
    }


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = os.environ["VECLIB_MAXIMUM_THREADS"] = str(THREADS)
    if sys.argv[1] == "truth":
        truth()
    elif sys.argv[1] == "run":
        run(int(sys.argv[2]))
    elif sys.argv[1] == "margins":
        print(json.dumps(margins(*results()), indent=1))
    elif sys.argv[1] == "report":
        found = report()
        print(json.dumps(found, indent=1))
        OUT.write_text(json.dumps(found, indent=1) + "\n")
