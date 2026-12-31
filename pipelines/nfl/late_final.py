"""The last test of the late ranges: a margin for each kind of spot, on new spots and histories.

    uv run python -m nfl.late_final truth      # the true odds, two ways
    uv run python -m nfl.late_final tables     # the endgame on 16 more resampled sets of games
    uv run python -m nfl.late_final run        # 16 new simulated histories, each fitted 40 times
    uv run python -m nfl.late_final report

Needs `nfl.late_ranges tables` first. Rules and results: docs/evals/nfl-late-final-v0.md
"""

import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import polars as pl

from nfl import late_ranges as first
from nfl import ranges
from nfl.late_ranges import KINDS, WORLDS, folder, kind_of
from nfl.wp.engine import MODEL

SEED = 2032
EACH = 200  # new spots of each kind. Half set the margins, half are scored.
LATE = 120  # where the mix starts to have a say
EASING = 90  # until here it's still coming in, so earlier spots are also judged on their own
HISTORIES, SETTING = 16, 6
MAINS = range(first.TABLES, first.TABLES + HISTORIES)  # tables no earlier test used
BAR, RIGHT = 0.88, 0.95


def situations() -> list[dict]:
    """Real spots from 2010 to 2023 that the first test didn't use, sorted by kind."""
    used = {tuple(s[k] for k in SAME) for s in first.situations()}
    lead = pl.col("team_score") - pl.col("opponent_score")
    d = pl.read_parquet(MODEL.parent / "decisions.parquet").filter(
        pl.col("season").is_between(2010, 2023)
        & (pl.col("quarter") == 4)
        & pl.col("half_seconds_left").is_between(5, LATE)
        & (pl.col("season_type") == "REG")
        & pl.col("decision_type").is_in(["fourth_down", "try"])
        & pl.all_horizontal(pl.col("favored_by", "total_line").is_not_null())
        & (lead.abs() <= 8)
    )
    groups: dict[str, list[dict]] = {k: [] for k in KINDS}
    for r in d.sort("game_id", "play_id").sample(fraction=1, shuffle=True, seed=SEED).to_dicts():
        s = first.situation(r)
        group = groups[kind_of(s)]
        if len(group) < EACH and tuple(s[k] for k in SAME) not in used:
            group.append(s)
    return [s for k in KINDS for s in groups[k]]


SAME = ("kind", "seconds_left", "score_diff", "favored_by", "total", "yards_to_goal", "yards_to_go")


def _truth(job: tuple[int, int, int]) -> tuple[int, int, int, float, float]:
    world, row, choice = job
    rng = np.random.default_rng([SEED, 1, *job])
    return world, row, choice, *first.played_out(situations()[row], world, choice, rng)


def truth() -> None:
    rows = situations()
    jobs = [
        (w, i, ranges.CHOICES[s["kind"]].index(c))
        for w in range(len(WORLDS)) for i, s in enumerate(rows) for c in ranges.legal(s)
    ]  # fmt: skip
    out, worst = np.full((len(WORLDS), len(rows), 3), np.nan), 0.0
    with ProcessPoolExecutor(first.WORKERS + 1) as pool:
        for w, i, choice, mean, error in pool.map(_truth, jobs, chunksize=8):
            out[w, i, choice], worst = mean, max(worst, error)
    np.save(folder() / "final-truth.npy", out)
    print(f"{len(jobs)} chances, largest standard error {worst:.4f}")


def tables() -> None:
    with ProcessPoolExecutor(3) as pool:
        for done in pool.map(first._table, MAINS):
            print("table", done, flush=True)


def _history(number: int) -> int:
    path = folder() / f"final-{number:03}.npy"
    if not path.exists():
        rows, others = situations(), list(range(ranges.REFITS))
        np.save(path, first.fitted(MAINS[number], rows, others, SEED))
    return number


def run() -> None:
    start = time.time()
    with ProcessPoolExecutor(first.WORKERS) as pool:
        for done in pool.map(_history, range(HISTORIES)):
            print(f"HISTORY {done} DONE, {(time.time() - start) / 60:.0f} minutes", flush=True)


def verdict(usual: dict, sharper: dict) -> dict[str, bool]:
    """The rules, for one kind of spot."""
    return {
        "gaps": bool(usual["gaps"]["held"] >= BAR),
        "chances": bool(usual["wins"]["held"] >= BAR),
        "sharper": all(sharper[k]["high"] >= BAR for k in ("gaps", "wins")),
        "right": (usual["right_when_clear"] or 0) >= RIGHT,
    }


def summary(d: pl.DataFrame) -> dict:
    clear = d.filter("clear")
    return {c: first.share(d, c) for c in ("gaps", "wins")} | {
        "clear": clear.height / d.height,
        "right_when_clear": clear["right"].mean(),
        "worst_when_clear": clear["cost"].max(),
        "points_long": d["long"].mean(),
        "off": d["off"].mean(),
    }


def report() -> None:
    rows, both = situations(), np.load(folder() / "final-truth.npy")
    files = [folder() / f"final-{n:03}.npy" for n in range(HISTORIES)]
    every = np.array([np.load(f) for f in files])  # history x fit x model x situation x choice
    every[..., ~np.isfinite(both[0])] = np.nan
    more = both[0].copy()
    more[:, 0] += first.MISS * first.conversion_worth(rows)
    worlds = dict(zip((*WORLDS, "converts more"), (*both, more), strict=True))
    out: dict = {"histories": HISTORIES, "situations": len(rows)}
    for j, name in enumerate(("now", "mix")):
        out[name], scored = {"margin": {}}, {w: [] for w in worlds}
        for g, kind in enumerate(KINDS):
            at = slice(g * EACH, (g + 1) * EACH)
            mine = rows[at]
            margin = first.needed(mine, both[0][at], every[:SETTING, :, j, at])
            out[name]["margin"][kind] = margin
            for w, true in worlds.items():
                d = first.calls(mine, true[at], every[SETTING:, :, j, at], margin)
                scored[w].append(d.with_columns(pl.col("row") + g * EACH))
        for w, parts in scored.items():
            d = pl.concat(parts)
            early = pl.col("row").is_in(
                [i for i, s in enumerate(rows) if s["seconds_left"] > EASING]
            )
            groups = {k: d.filter(pl.col("kind") == k) for k in KINDS}
            groups |= {"all": d, "2:00 to 1:31": d.filter(early), "1:30 or less": d.filter(~early)}
            # Added after scoring, and not a rule: each kind in the window labels would show in.
            groups |= {f"{k}, 1:30": groups[k].filter(~early) for k in KINDS}
            out[name][w] = {k: summary(g) for k, g in groups.items()}
        out[name]["passes"] = {
            k: verdict(out[name]["usual"][k], out[name]["sharper"][k]) for k in out[name]["usual"]
        }
        show(name, out[name], worlds)
    path = MODEL.parents[2] / "docs/evals/nfl-late-final.json"
    path.write_text(json.dumps(out, indent=1) + "\n")


def show(name: str, found: dict, worlds: dict) -> None:
    for w in worlds:
        print(f"\n{name}, {w} world")
        for k, s in found[w].items():
            held = "  ".join(
                "{} {:.1f} ({:.1f} to {:.1f})".format(
                    c, *(100 * s[c][k] for k in ("held", "low", "high"))
                )
                for c in ("gaps", "wins")
            )
            print(f"  {k:19} n {s['gaps']['situations']:3} {held}  clear {100 * s['clear']:.0f}%, "
                  f"right {100 * (s['right_when_clear'] or 0):.1f}%, worst "
                  f"{s['worst_when_clear'] or 0:.1f}  long {s['points_long']:.1f}  off "
                  f"{s['off']:.1f}  {found['margin'].get(k, '')}")  # fmt: skip
    for k, rules in found["passes"].items():
        print(f"  {k:19} {'PASSES' if all(rules.values()) else 'fails'} {rules}")


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = os.environ["VECLIB_MAXIMUM_THREADS"] = str(ranges.THREADS)
    {"truth": truth, "tables": tables, "run": run, "report": report}[sys.argv[1]]()
