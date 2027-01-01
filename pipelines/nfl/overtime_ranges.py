"""Do the 90% ranges hold in overtime? The test in `nfl.ranges`, for overtime under today's rules.

    uv run python -m nfl.overtime_ranges truth     # the true odds of 300 situations
    uv run python -m nfl.overtime_ranges run 12    # 12 histories, each fitted 40 times
    uv run python -m nfl.overtime_ranges margins   # from the even-numbered situations
    uv run python -m nfl.overtime_ranges report    # writes docs/evals/nfl-overtime-ranges.json

Fourth downs are real overtime ones, valued as if played today. Few teams have trailed by a
touchdown in overtime, because until 2025 the game was over by then, so those spots come from late
in the fourth quarter. Tries are the four scores there can be. The margin is set on the
even-numbered situations and checked on the odd ones.

**When a label shows.** Set before the second run (2026-12-30, after the drives model was refitted),
from the even-numbered situations and the first run. Spots are split by what the model leans on:
the next score wins; a field goal counts, on a first possession or down 3; or somebody needs a
touchdown, which covers a team down 6 to 8 and every try. Each part has its own margin. A part gets
clear and close labels only if, on the odd-numbered situations, its ranges for the gaps and for the
chances of winning both hold the truth at least 88% of the time.

Overtime answers don't use the first-down model, so it isn't fitted here. That makes this quick.
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import fields

import numpy as np
import polars as pl

from nfl.ranges import (
    CHOICES,
    PLAYS,
    REFITS,
    SEED,
    SHARE,
    THREADS,
    WORKERS,
    _share,
    each,
    label,
    legal,
    undecided,
)
from nfl.wp.engine import MODEL

SEASON, PERIOD = 2025, 600
FOURTHS = {"first": 90, "level": 90, "down 3": 30, "down 6 to 8": 30}
TRIES = {6: 24, -1: 24, 0: 6, -2: 6}  # by score after the touchdown
# Points added to each side of a range. Set by `margins` on the even-numbered situations. summary.ts
# has the same numbers.
PARTS = ("next_score_wins", "field_goal_counts", "touchdown_needed")
MARGIN = {
    "gap": {"next_score_wins": 3.2, "field_goal_counts": 4.5, "touchdown_needed": 18.8},
    "win": {"next_score_wins": 2.5, "field_goal_counts": 2.8, "touchdown_needed": 18.5},
}
HOLDS = 0.88  # a part has to reach this to get labels
OUT = MODEL.parents[2] / "docs/evals/nfl-overtime-ranges.json"


def part(s: dict) -> str:
    if s["kind"] == "touchdown" or s["score_diff"] <= -6:
        return "touchdown_needed"
    return "next_score_wins" if s["possession"] == 3 else "field_goal_counts"


def folder():
    from nfl.download import RAW

    path = RAW / ".overtime"
    path.mkdir(exist_ok=True)
    return path


def pools() -> dict[str, pl.DataFrame]:
    """Real decisions to draw situations from."""
    from nfl.coaches.states import possessions
    from nfl.download import RAW
    from nfl.fourth.data import load_plays
    from nfl.wp import data as wp

    drive = possessions(wp._events(load_plays(RAW))).with_columns(pl.col("play_id").cast(pl.Int32))
    d = (
        pl.read_parquet(MODEL.parent / "decisions.parquet")
        .filter(pl.col("season") < wp.SEALED_FROM, pl.col("season_type") == "REG")
        .drop_nulls(["favored_by", "total_line"])
        .join(drive, on=["game_id", "play_id"], how="left")
        .with_columns(diff=pl.col("team_score") - pl.col("opponent_score"))
        .sort("game_id", "play_id")
    )
    left, diff, fourth = (
        pl.col("half_seconds_left"),
        pl.col("diff"),
        pl.col("decision_type") == "fourth_down",
    )
    extra = d.filter(fourth, pl.col("quarter") == 5, left > 10)
    late = d.filter(pl.col("quarter") == 4, left.is_between(11, PERIOD), diff.is_between(-8, -4))
    return {
        "first": extra.filter(diff == 0, pl.col("possession") == 1),
        "level": extra.filter(diff == 0, pl.col("possession") > 1),
        "down 3": extra.filter(diff == -3),
        "down 6 to 8": late.filter(fourth),
        "late": late,
    }


def as_overtime(kind: str, group: str, score: int, number: int, r: dict) -> dict:
    """A real decision, as if made in overtime today."""
    seconds = r["half_seconds_left"]
    return {
        "kind": kind, "group": group, "season": SEASON, "quarter": 5,
        # A 15-minute overtime is moved on to where a 10-minute one would be.
        "seconds_left": float(seconds - 300 if seconds > PERIOD else seconds),
        "score_diff": score, "possession": number, "favored_by": r["favored_by"],
        "total": r["total_line"], "yards_to_goal": r["yards_to_goal"],
        "yards_to_go": r["yards_to_go"], "roof": r["roof"] or "outdoors",
        "home": 0.5 if r["neutral_site"] else float(r["is_home"]),
        "timeouts": min(r["team_timeouts"], 2),
        "opponent_timeouts": min(r["opponent_timeouts"], 2),
        "receives_second_half": None,
    }  # fmt: skip


def situations() -> list[dict]:
    path = folder() / "situations.json"
    if path.exists():
        return json.loads(path.read_text())
    of, rng, rows = pools(), np.random.default_rng(SEED), []

    def add(*args) -> None:
        rows.append(as_overtime(*args))

    for group, n in FOURTHS.items():
        for r in of[group].sample(n, seed=SEED).to_dicts():
            score = 0 if group in ("first", "level") else -3
            if group == "down 6 to 8":
                score = int(rng.choice([-6, -7, -8], p=[0.1, 0.8, 0.1]))
            add("fourth_down", group, score, {"first": 1, "level": 3}.get(group, 2), r)
    for score, n in TRIES.items():
        for r in of["late"].sample(n, seed=SEED + 10 + score).to_dicts():
            add("touchdown", "try", score, 1 if score == 6 else 2, r)
    path.write_text(json.dumps(rows))
    return rows


# --- The truth and the fits ----------------------------------------------------------------------


def _truth(job: tuple[int, int]) -> tuple[int, int, float, float]:
    from nfl.simulate import World, true_chance

    i, choice = job
    s = situations()[i]
    rng = np.random.default_rng([SEED, 11, i, choice])
    return i, choice, *true_chance(World.shipped(), s, choice, PLAYS, rng)


def truth() -> None:
    rows = situations()
    jobs = [(i, CHOICES[s["kind"]].index(c)) for i, s in enumerate(rows) for c in legal(s)]
    true, error = np.full((len(rows), 3), np.nan), 0.0
    with ProcessPoolExecutor(WORKERS) as pool:
        for i, choice, mean, e in pool.map(_truth, jobs, chunksize=4):
            true[i, choice], error = mean, max(error, e)
    np.save(folder() / "truth.npy", true)
    print("largest standard error", error)


def values(win, model, rows: list[dict]) -> np.ndarray:
    """The chance of winning, by situation and choice. NaN where a choice isn't legal."""
    from nfl.fourth.states import Fourth

    out, names = np.full((len(rows), 3), np.nan), {f.name for f in fields(Fourth)}
    fourths = [i for i, r in enumerate(rows) if r["kind"] == "fourth_down"]
    states = [Fourth(**{k: v for k, v in rows[i].items() if k in names}) for i in fourths]
    found = model.value(states, win)
    for j, action in enumerate(CHOICES["fourth_down"]):
        got = found.filter(pl.col("action") == action).sort("row")["value"]
        out[fourths, j] = got.cast(pl.Float64).fill_null(np.nan).to_numpy()
    for i, r in enumerate(rows):
        if r["kind"] == "touchdown":
            state = {**r, "playoff": False}
            out[i, :2] = win.overtime_tries(state, r["possession"], r["score_diff"])
    return out


def fits(number: int):
    """One simulated history's main fit, then its refits: a win engine and the outcome models."""
    from nfl.draws import resample
    from nfl.fourth import engine as fourth
    from nfl.simulate import World, schedule, season_tables
    from nfl.wp.engine import Engine, fit_tries
    from nfl.wp.kickoff import Kickoffs
    from nfl.wp.overtime import Drives, Overtime

    games = schedule()
    rng = np.random.default_rng([SEED, 2, number])
    t, fourth_tables = season_tables(World.shipped(), games, rng)
    ids = games["game_id"].to_list()
    for refit in range(REFITS + 1):
        draws = resample(ids, refit - 1, seed=SEED + 1 + number) if refit else None
        kickoffs, tries = Kickoffs.fit(t.kickoffs, draws), fit_tries(t.tries, draws)
        extra = Overtime(Drives.fit(t.first_downs, draws), kickoffs, tries)
        yield Engine(None, kickoffs, extra, tries, SEASON), fourth.fit(fourth_tables, draws)


def _history(number: int) -> int:
    path = folder() / f"history-{number:03}.npy"
    if not path.exists():
        rows = situations()
        np.save(path, np.array([values(win, model, rows) for win, model in fits(number)]))
    return number


def run(count: int) -> None:
    situations()
    with ProcessPoolExecutor(WORKERS) as pool:
        for done in pool.map(_history, range(count)):
            print("history", done, flush=True)


# --- The report ----------------------------------------------------------------------------------


def results() -> tuple[list[dict], np.ndarray, np.ndarray]:
    true = np.load(folder() / "truth.npy")
    every = np.array([np.load(f) for f in sorted(folder().glob("history-*.npy"))])
    every[..., ~np.isfinite(true)] = np.nan
    return situations(), true, every


def margins(rows: list[dict], true: np.ndarray, every: np.ndarray) -> dict[str, dict[str, float]]:
    need: dict[str, dict[str, list]] = {k: {p: [] for p in PARTS} for k in MARGIN}
    for fits in every:
        for i in range(0, len(true), 2):
            m, ok, now = fits[0, i], np.isfinite(fits[0, i]), part(rows[i])
            best, _, (rivals, low, high) = label(m, fits[1:, i])
            t = true[i, best] - true[i, rivals]
            miss = np.maximum(low - t, t - high).max() / undecided(m[ok]).max()
            need["gap"][now].append(100 * miss)
            low, high = (side[0] for side in each(fits[1:, i][None][..., ok]))
            miss = np.maximum(low - true[i, ok], true[i, ok] - high) / undecided(m[ok])
            need["win"][now].extend(100 * miss)
    return {
        k: {p: round(max(0.0, float(np.quantile(v, SHARE))), 1) for p, v in parts.items() if v}
        for k, parts in need.items()
    }


def calls(rows: list[dict], true: np.ndarray, every: np.ndarray, margin: dict) -> dict:
    """What the app would show on the odd-numbered situations."""
    out = []
    for h, fits in enumerate(every):
        for i in range(1, len(rows), 2):
            m, ok, now = fits[0, i], np.isfinite(fits[0, i]), part(rows[i])
            best, near, (rivals, low, high) = label(m, fits[1:, i], margin["gap"][now])
            truly, t = int(np.nanargmax(true[i])), true[i, best] - true[i, rivals]
            win_low, win_high = (side[0] for side in each(fits[1:, i][None][..., ok]))
            more = margin["win"][now] / 100 * undecided(m[ok])
            held = (win_low - more <= true[i, ok]) & (true[i, ok] <= win_high + more)
            out.append(
                {
                    "history": h, "row": i, "group": rows[i]["group"], "part": now,
                    "clear": len(near) == 1, "right": best == truly, "contains": truly in near,
                    "cost": 100 * (true[i, truly] - true[i, best]),
                    "gaps": float(((low <= t) & (t <= high)).all()), "wins": float(held.mean()),
                    "long": 100 * float((high - low).mean()),
                }
            )  # fmt: skip
    d = pl.DataFrame(out)
    parts = {"all": d} | {g: d.filter(pl.col("group") == g) for g in [*FOURTHS, "try"]}
    parts |= {p: d.filter(pl.col("part") == p) for p in PARTS}
    parts["fourth downs"] = d.filter(pl.col("group") != "try")
    return {k: _summary(v) for k, v in parts.items() if v.height}


def _summary(d: pl.DataFrame) -> dict:
    clear, close, found = d.filter("clear"), d.filter(~pl.col("clear")), {}
    for name in ("gaps", "wins"):
        ok = d.sort("history", "row")[name].to_numpy().reshape(d["history"].n_unique(), -1)
        found[f"{name}_held"] = _share(ok, np.arange(ok.shape[1]))
    return found | {
        "gap_points_long": d["long"].mean(), "clear_share": clear.height / d.height,
        "right_when_clear": clear["right"].mean(), "cost_when_clear": clear["cost"].mean(),
        "worst_cost_when_clear": clear["cost"].max(),
        "best_in_contention_when_close": close["contains"].mean(),
    }  # fmt: skip


def report() -> dict:
    rows, true, every = results()
    after = calls(rows, true, every, MARGIN)
    error = 100 * (every[:, 0].mean(0) - true)
    groups = np.array([r["group"] for r in rows])
    return {
        "histories": len(every), "refits": REFITS, "situations": len(rows),
        "steady_error": {
            g: [round(float(x), 2) if np.isfinite(x) else None
                for x in np.nanmean(error[groups == g], 0)]
            for g in [*FOURTHS, "try"]
        },
        "worst_steady_error": float(np.nanmax(np.abs(error))),
        "margins": margins(rows, true, every),
        "before": calls(rows, true, every, {k: dict.fromkeys(PARTS, 0.0) for k in MARGIN}),
        "after": after,
        "labels": {
            p: all(after[p][k]["held"] >= HOLDS for k in ("gaps_held", "wins_held")) for p in PARTS
        },
    }  # fmt: skip


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = os.environ["VECLIB_MAXIMUM_THREADS"] = str(THREADS)
    step = sys.argv[1] if len(sys.argv) > 1 else ""
    if step == "truth":
        truth()
    elif step == "run":
        run(int(sys.argv[2]))
    elif step == "margins":
        print(json.dumps(margins(*results()), indent=1))
    elif step == "report":
        found = report()
        print(json.dumps(found, indent=1))
        OUT.write_text(json.dumps(found, indent=1) + "\n")
    else:
        raise SystemExit(__doc__)
