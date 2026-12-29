"""Would a step at every lead fix the model late in close games?

    uv run python -m nfl.wp.late real        # too high or too low, by score, on 2010-23
    uv run python -m nfl.wp.late simulated   # errors on simulated seasons, where the truth is known

`real` scores each season with models fitted on earlier ones. `simulated` needs the saved results
of nfl.ranges. Overall scores: `uv run python -m nfl.wp.search every-lead+trees --against=run-out`.
Results: docs/evals/nfl-late-scores-v0.md
"""

import os
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import polars as pl

from nfl import ranges
from nfl.wp import first_down as fd
from nfl.wp import search
from nfl.wp.evaluate import Games

SHIPS, TRIED = "run-out", "every-lead+trees"
HISTORIES, WORKERS, THREADS = 8, 4, 2


def _score(job: tuple[str, tuple[int, int, int]]) -> None:
    name, (last, first, end) = job
    search.run(name, search.first_downs(), (1999, last), (first, end))


def real() -> None:
    names = (SHIPS, TRIED)
    with ProcessPoolExecutor(WORKERS) as pool:
        list(pool.map(_score, [(n, o) for o in search.ORIGINS for n in names]))
    rows = search.first_downs()
    held = pl.concat([rows.filter(pl.col("season").is_between(a, b)) for _, a, b in search.ORIGINS])
    chance = {
        n: np.concatenate([search.run(n, rows, (1999, z), (a, b)) for z, a, b in search.ORIGINS])
        for n in names
    }
    won, diff = held["won"].to_numpy(), held["score_diff"].to_numpy()
    left = held["half_seconds"].to_numpy() + 1800 * held["first_half"].to_numpy()
    open_ = ~fd.can_kneel_out(search.inputs(held))
    for low, high in ((120, 300), (30, 120)):
        for lead in range(-8, 9):
            m = open_ & (diff == lead) & (left >= low) & (left < high)
            games = Games(held.filter(pl.Series(m))["game_id"])
            line = f"{lead:+d}, {low} to {high} seconds: won {100 * won[m].mean():.1f}%"
            for n in names:
                ends = [100 * x for x in games.mean_range((chance[n] - won)[m])]
                line += f" | {n} {100 * (chance[n] - won)[m].mean():+.1f} "
                line += f"({ends[0]:+.1f} to {ends[1]:+.1f})"
            print(line)


def _values(history: int) -> np.ndarray:
    """The 400 situations of nfl.ranges, valued with the candidate fitted on one history."""
    from nfl.fourth import engine as fourth
    from nfl.simulate import World, schedule, season_tables
    from nfl.wp import engine as wp

    rng = np.random.default_rng([ranges.SEED, 2, history])
    tables, fourth_tables = season_tables(World.shipped(), schedule(), rng)
    first = tables.first_downs
    s = fd.inputs(first)
    keep = ~fd.can_kneel_out(s)
    predict = search.every_lead({k: v[keep] for k, v in s.items()}, first["won"].to_numpy()[keep])
    model = replace(wp.fit(tables), first_down=SimpleNamespace(predict=predict))
    return ranges.values(model, fourth.fit(fourth_tables), ranges.situations())


def simulated() -> None:
    rows, true, every = ranges.results()
    with ProcessPoolExecutor(WORKERS) as pool:
        tried = np.array(list(pool.map(_values, range(HISTORIES))))
    tried[:, ~np.isfinite(true)] = np.nan
    part = np.array([ranges.part_of_game(r) for r in rows])
    for name in ("all", *ranges.MARGIN["gap"]):
        at = np.nonzero((part == name) | (name == "all"))[0]
        some = [rows[i] for i in at]
        truth = ranges.gaps(true[at], some)[0]
        for label, v in ((SHIPS, every[:HISTORIES, 0]), (TRIED, tried)):
            error = ranges.gaps(v[:, at], some)[0] - truth
            picks = np.nanargmax(np.nan_to_num(v[:, at], nan=-1), -1)
            lost = np.nanmax(true[at], 1) - true[at][np.arange(len(at)), picks]
            print(
                f"{name}, {label}: gaps off by {100 * np.sqrt((error**2).mean()):.2f}, "
                f"steady part {100 * np.sqrt((error.mean(0) ** 2).mean()):.2f}, "
                f"given up by its picks {100 * lost.mean():.3f}"
            )


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = os.environ["VECLIB_MAXIMUM_THREADS"] = str(THREADS)
    {"real": real, "simulated": simulated}[sys.argv[1]]()
