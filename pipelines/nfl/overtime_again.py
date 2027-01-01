"""A bigger, fresh test of the ranges once the next overtime score wins.

    uv run python -m nfl.overtime_again truth    # the true odds of 200 new situations
    uv run python -m nfl.overtime_again run      # 12 new histories, each fitted 40 times
    uv run python -m nfl.overtime_again report   # writes docs/evals/nfl-overtime-again.json

`nfl.overtime_ranges` had 45 situations to check this on, and its two runs landed on either side of
the bar. These are real overtime fourth downs it didn't use. The rule was committed before the first
run (docs/evals/nfl-overtime-v0.md): the margin is set on the even-numbered situations, and labels
need both kinds of range to hold at least 88% of the time on the odd ones.
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from nfl import overtime_ranges as first
from nfl.ranges import PLAYS, SEED, THREADS, WORKERS, legal

COUNT = 200
HISTORIES = range(12, 24)  # the first test had 0 to 11
CHOICES = ("go", "field_goal", "punt")
OUT = first.OUT.with_name("nfl-overtime-again.json")


def folder():
    path = first.folder() / "again"
    path.mkdir(exist_ok=True)
    return path


def situations() -> list[dict]:
    path = folder() / "situations.json"
    if path.exists():
        return json.loads(path.read_text())
    level = first.pools()["level"]
    used = level.sample(first.FOURTHS["level"], seed=SEED).select("game_id", "play_id")
    new = level.join(used, on=["game_id", "play_id"], how="anti").sample(COUNT, seed=SEED + 1)
    rows = [first.as_overtime("fourth_down", "level", 0, 3, r) for r in new.to_dicts()]
    path.write_text(json.dumps(rows))
    return rows


def _truth(job: tuple[int, int]) -> tuple[int, int, float]:
    from nfl.simulate import World, true_chance

    i, choice = job
    rng = np.random.default_rng([SEED, 12, i, choice])
    return i, choice, true_chance(World.shipped(), situations()[i], choice, PLAYS, rng)[0]


def truth() -> None:
    rows = situations()
    true = np.full((len(rows), 3), np.nan)
    jobs = [(i, CHOICES.index(c)) for i, s in enumerate(rows) for c in legal(s)]
    with ProcessPoolExecutor(WORKERS) as pool:
        for i, choice, mean in pool.map(_truth, jobs, chunksize=4):
            true[i, choice] = mean
    np.save(folder() / "truth.npy", true)


def _history(number: int) -> int:
    path = folder() / f"history-{number:03}.npy"
    if not path.exists():
        rows = situations()
        found = [first.values(win, model, rows) for win, model in first.fits(number)]
        np.save(path, np.array(found))
    return number


def run() -> None:
    situations()
    with ProcessPoolExecutor(WORKERS) as pool:
        for done in pool.map(_history, HISTORIES):
            print("history", done, flush=True)


def report() -> dict:
    rows, true = situations(), np.load(folder() / "truth.npy")
    every = np.array([np.load(folder() / f"history-{i:03}.npy") for i in HISTORIES])
    every[..., ~np.isfinite(true)] = np.nan
    part = first.PARTS[0]
    margin = {k: {part: m[part]} for k, m in first.margins(rows, true, every).items()}
    held = first.calls(rows, true, every, margin)[part]
    return {
        "situations": len(rows), "histories": len(every), "refits": first.REFITS,
        "margins": {k: m[part] for k, m in margin.items()}, "after": held,
        "labels": all(held[k]["held"] >= first.HOLDS for k in ("gaps_held", "wins_held")),
    }  # fmt: skip


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = os.environ["VECLIB_MAXIMUM_THREADS"] = str(THREADS)
    step = sys.argv[1] if len(sys.argv) > 1 else ""
    if step in ("truth", "run"):
        {"truth": truth, "run": run}[step]()
    elif step == "report":
        found = report()
        print(json.dumps(found, indent=1))
        OUT.write_text(json.dumps(found, indent=1) + "\n")
    else:
        raise SystemExit(__doc__)
