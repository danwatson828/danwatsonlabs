"""The range test, run again on situations and simulated seasons that nothing was set on.

    uv run python -m nfl.ranges_again truth     # the true odds of 400 new situations
    uv run python -m nfl.ranges_again run 8     # 8 new histories, each fitted 40 times
    uv run python -m nfl.ranges_again refits    # do the labels depend on which 50 refits we drew?
    uv run python -m nfl.ranges_again report    # writes docs/evals/nfl-range-recheck.json

Why again: `nfl.ranges` was run before the late-game changes of 2026-12-30, on 200 held-out
situations that shared their simulated seasons with the ones the margins were set on. Here both are
new, and the margins stay as they are.

Rules, set and committed before the first run:

- **Pass:** at least 88% of calls have every gap held, and at least 88% of chances of winning are
  held, over all 400 situations. The same target as before (PRD). Parts of the game are reported
  beside it and can miss on their own.
- **Whatever comes out is published,** and the margins aren't changed to fit it. A miss is a reason
  for a new margin set on new situations, not on these.
- **Refits pass** if the clear or close label changes on under 5% of real fourth downs when another
  50 refits are drawn.
- **No pass mark for the stress test.** The simulator's fourth downs convert at exactly the rate the
  shipped model's form can fit, so it can't show what a wrong conversion rate does. We move the
  truth by the miss seen in 2024 and 2025 (3.1 points, either way) and count again.
"""

import hashlib
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import polars as pl

from nfl.ranges import (
    CHOICES,
    FOURTHS,
    MARGIN,
    PLAYS,
    REFITS,
    SEASON,
    TRIES,
    _share,
    each,
    label,
    legal,
    part_of_game,
    undecided,
    values,
)
from nfl.wp.engine import MODEL

SEED = 3031
FIRST_TEST = 2027  # the seed of `nfl.ranges.situations`, whose plays are left out here
WORKERS, THREADS = 4, 2
MISS = 0.031  # conversions in 2024-25, actual minus predicted: nfl-fourth-down-outcomes-v0.md
TARGET, FLIPS = 0.88, 0.05
OUT = MODEL.parents[2] / "docs/evals/nfl-range-recheck.json"


def folder():
    from nfl.download import RAW

    path = RAW / ".ranges-again"
    path.mkdir(exist_ok=True)
    return path


def pools() -> dict[str, pl.DataFrame]:
    """The plays `nfl.ranges.situations` draws from, by kind and by whether it's the fourth."""
    d = pl.read_parquet(MODEL.parent / "decisions.parquet").filter(
        pl.col("season").is_between(2018, 2023)
        & (pl.col("quarter") <= 4)
        & ((pl.col("team_score") - pl.col("opponent_score")).abs() <= 14)
        & (pl.col("season_type") == "REG")
        & (pl.col("half_seconds_left") > 10)
        & pl.col("favored_by").is_not_null()
        & pl.col("total_line").is_not_null()
    )
    out = {}
    for kind, name in (("fourth_down", "fourth_down"), ("touchdown", "try")):
        some = d.filter(pl.col("decision_type") == name).sort("game_id", "play_id")
        for late in (True, False):
            out[kind, late] = some.filter((pl.col("quarter") == 4) == late)
    return out


def situations() -> list[dict]:
    """400 real spots, drawn as in the first test but none of them from it."""
    rows = []
    for (kind, _), pool in pools().items():
        n = (FOURTHS if kind == "fourth_down" else TRIES) // 2
        used = pool.sample(n, seed=FIRST_TEST).select("game_id", "play_id")
        fresh = pool.join(used, on=["game_id", "play_id"], how="anti", maintain_order="left")
        for r in fresh.sample(n, seed=SEED).to_dicts():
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


def _truth(job: tuple[int, int]) -> tuple[int, int, float, float]:
    from nfl.simulate import World, true_chance

    row, choice = job
    s = situations()[row]
    if s["kind"] == "touchdown":
        s = {**s, "yards_to_goal": 2, "yards_to_go": 2}
    rng = np.random.default_rng([SEED, 1, row, choice])
    return row, choice, *true_chance(World.shipped(), s, choice, PLAYS, rng)


def truth() -> None:
    rows = situations()
    jobs = [(i, CHOICES[s["kind"]].index(c)) for i, s in enumerate(rows) for c in legal(s)]
    out = np.full((len(rows), 3), np.nan)
    with ProcessPoolExecutor(WORKERS) as pool:
        for i, choice, mean, _ in pool.map(_truth, jobs, chunksize=4):
            out[i, choice] = mean
    np.save(folder() / "truth.npy", out)


def _history(number: int) -> int:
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
    ids, out = games["game_id"].to_list(), []
    for refit in range(REFITS + 1):
        draws = resample(ids, refit - 1, seed=SEED + 1 + number) if refit else None
        out.append(values(wp.fit(wp_tables, draws), fourth.fit(fourth_tables, draws), rows))
        print(f"history {number}, fit {refit}", flush=True)
    np.save(path, np.array(out))
    return number


def run(count: int) -> None:
    start = time.time()
    with ProcessPoolExecutor(WORKERS) as pool:
        for done in pool.map(_history, range(count)):
            print(f"history {done} done, {(time.time() - start) / 60:.0f} minutes", flush=True)


# --- Counting ------------------------------------------------------------------------------------


def calls(rows: list[dict], true: np.ndarray, every: np.ndarray) -> pl.DataFrame:
    """What the app would show for each situation in each history, and whether it was right."""
    out = []
    for h, fits in enumerate(every):
        for i, s in enumerate(rows):
            part, m, ok = part_of_game(s), fits[0, i], np.isfinite(fits[0, i])
            best, near, (rivals, low, high) = label(m, fits[1:, i], MARGIN["gap"][part])
            t, truly = true[i, best] - true[i, rivals], int(np.nanargmax(true[i]))
            lo, hi = (side[0] for side in each(fits[1:, i][None][..., ok]))
            more = MARGIN["win"][part] / 100 * undecided(m[ok])
            out.append(
                {
                    "history": h, "row": i, "part": part, "kind": s["kind"],
                    "clear": len(near) == 1, "right": best == truly,
                    "cost": 100 * (true[i, truly] - true[i, best]), "best_is_go": best == 0,
                    "gaps_held": float(((low <= t) & (t <= high)).all()),
                    "wins_held": float(((lo - more <= true[i, ok])
                                        & (true[i, ok] <= hi + more)).mean()),
                    "last_2_15": s["quarter"] == 4 and s["seconds_left"] <= 135
                    and abs(s["score_diff"]) <= 8,
                }
            )  # fmt: skip
    return pl.DataFrame(out)


def summary(d: pl.DataFrame) -> dict:
    clear = d.filter("clear")
    out = {"situations": d["row"].n_unique(), "clear_share": d["clear"].mean()}
    for name in ("gaps_held", "wins_held"):
        ok = d.sort("history", "row")[name].to_numpy().reshape(d["history"].n_unique(), -1)
        out[name] = {k: float(v) for k, v in _share(ok, np.arange(ok.shape[1])).items()}
    return out | {
        "clear_calls": clear.height,
        "right_when_clear": clear["right"].mean(),
        "worst_cost_when_clear": clear["cost"].max(),
    }


def parts(d: pl.DataFrame) -> dict[str, pl.DataFrame]:
    out = {"all": d} | {p: d.filter(pl.col("part") == p) for p in MARGIN["gap"]}
    out |= {k: d.filter(pl.col("kind") == k) for k in CHOICES}
    return out | {"labelled in the app": d.filter(~pl.col("last_2_15"))}


def as_in_a_season(d: pl.DataFrame) -> dict:
    """Fourth downs only, weighted so each part of the game counts as often as it really comes up
    within two scores. The test draws half its situations from the fourth quarter."""
    pool = pl.concat([p for (kind, _), p in pools().items() if kind == "fourth_down"])
    real = pl.Series([
        part_of_game({"quarter": q, "score_diff": a - b, "seconds_left": t})
        for q, a, b, t in pool.select(
            "quarter", "team_score", "opponent_score", "half_seconds_left"
        ).iter_rows()
    ])  # fmt: skip
    share = {p: float((real == p).mean()) for p in MARGIN["gap"]}
    some = d.filter(pl.col("kind") == "fourth_down")
    held = {p: some.filter(pl.col("part") == p)["gaps_held"].mean() for p in share}
    return {"share": share, "gaps_held": sum(share[p] * held[p] for p in share)}


def conversion_worth(rows: list[dict]) -> np.ndarray:
    """What converting is worth over failing, for each fourth down. Blank for tries."""
    from dataclasses import fields

    from nfl.fourth import engine as fourth
    from nfl.fourth.states import STATE_FIELDS, Fourth
    from nfl.wp import engine as wp

    names = {f.name for f in fields(Fourth)}
    which = [i for i, r in enumerate(rows) if r["kind"] == "fourth_down"]
    states = [Fourth(**{k: v for k, v in rows[i].items() if k in names}) for i in which]
    found = fourth.load().outcomes(states, "go")
    p = wp.load().win_probability(found.select(STATE_FIELDS))
    mine, row, chance = (found[c].to_numpy() for c in ("mine", "row", "chance"))
    p, n = np.where(mine, p, 1 - p), len(which)
    good, bad = (
        np.bincount(row, m * chance * p, n) / np.bincount(row, m * chance, n) for m in (mine, ~mine)
    )
    out = np.zeros(len(rows))
    out[which] = good - bad
    return out


def overtime_matters(rows: list[dict]) -> dict:
    """How far regulation answers move if the overtime model changes. It reaches them only as the
    value of a tie after four quarters, which is one half for even teams whatever the model. So we
    make the favorite's edge in overtime half as big again. Added after the test, to say whether an
    overtime-only refit needs it rerun."""
    from nfl.fourth import engine as fourth
    from nfl.wp import engine as wp
    from nfl.wp.overtime import Overtime

    before, usual = values(wp.load(), fourth.load(), rows), Overtime.start
    try:
        Overtime.start = lambda *a: 0.5 + 1.5 * (usual(*a) - 0.5)
        after = values(wp.load(), fourth.load(), rows)
    finally:
        Overtime.start = usual
    move = 100 * np.abs(after - before)
    behind = [v - np.nanmax(v, 1, keepdims=True) for v in (before, after)]
    lead = 100 * np.abs(behind[1] - behind[0])
    return {
        "largest_move_in_a_chance": float(np.nanmax(move)),
        "average_move_in_a_chance": float(np.nanmean(move)),
        "largest_move_in_a_gap": float(np.nanmax(lead)),
        "average_move_in_a_gap": float(np.nanmean(lead)),
        "best_option_changed": int((np.nanargmax(before, 1) != np.nanargmax(after, 1)).sum()),
    }


def tested_files() -> dict[str, str]:
    names = ("win-probability.json", "fourth-down.json")
    return {n: hashlib.sha256((MODEL.parent / n).read_bytes()).hexdigest() for n in names}


def without_overtime() -> str:
    """A digest of the win probability model that an overtime-only refit leaves alone. The overtime
    model is the file's "drives"."""
    body = json.loads(MODEL.read_text())
    del body["drives"]
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()


def report() -> None:
    rows, true = situations(), np.load(folder() / "truth.npy")
    every = np.array([np.load(f) for f in sorted(folder().glob("history-*.npy"))])
    every[..., ~np.isfinite(true)] = np.nan
    d = calls(rows, true, every)
    found = {k: summary(v) for k, v in parts(d).items()}
    worth, stress = conversion_worth(rows), {}
    for name, miss in (("convert_more", MISS), ("convert_less", -MISS)):
        moved = true.copy()
        moved[:, 0] += np.where([r["kind"] == "fourth_down" for r in rows], miss * worth, 0)
        some = calls(rows, moved, every).filter(pl.col("kind") == "fourth_down")
        stress[name] = {k: summary(v) for k, v in parts(some).items() if v.height}
    out = {
        "histories": len(every), "refits": every.shape[1] - 1, "target": TARGET,
        "passes": min(found["all"][k]["held"] for k in ("gaps_held", "wins_held")) >= TARGET,
        "results": found, "as_in_a_season": as_in_a_season(d),
        "conversion_miss": MISS, "conversion_worth": float(worth[worth != 0].mean()),
        "stress": stress,
        "overtime": overtime_matters(rows), "files": tested_files(),
        "win_probability_without_overtime": without_overtime(),
        "other_refits": json.loads((folder() / "refits.json").read_text()),
    }  # fmt: skip
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


# --- Another 50 refits ---------------------------------------------------------------------------


def refits() -> None:
    """Labels for 1,500 real fourth downs (the ones `nfl.checks labels` uses) from refits 1 to 50,
    which the app ships, and from 51 to 100. Looks at no results."""
    from nfl import checks
    from nfl.fourth import engine as fourth
    from nfl.fourth.evaluate import from_decisions
    from nfl.wp import engine as wp

    states = from_decisions(checks.decisions(*checks.TUNE).sample(checks.SAMPLE, seed=1))
    main = checks.values(fourth.load(), wp.load(), states)
    with ProcessPoolExecutor(WORKERS, initializer=checks._load, initargs=(states,)) as pool:
        draws = np.array(list(pool.map(checks._draw, range(100))))
    part = [part_of_game(s) for s in states.to_dicts()]
    near = [
        [label(main[i], some[:, i], MARGIN["gap"][p])[1] for i, p in enumerate(part)]
        for some in (draws[:50], draws[50:])
    ]
    clear = np.array([[len(n) == 1 for n in side] for side in near])
    changed = float((clear[0] != clear[1]).mean())
    out = {
        "fourth_downs": len(main), "clear": [float(c.mean()) for c in clear],
        "label_changed": changed,
        "options_changed": float(np.mean([set(a) != set(b) for a, b in zip(*near, strict=True)])),
        "passes": changed < FLIPS,
    }  # fmt: skip
    (folder() / "refits.json").write_text(json.dumps(out))
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = os.environ["VECLIB_MAXIMUM_THREADS"] = str(THREADS)
    if sys.argv[1] == "run":
        run(int(sys.argv[2]))
    else:
        {"truth": truth, "refits": refits, "report": report}[sys.argv[1]]()
