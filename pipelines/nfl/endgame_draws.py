"""Refit the last-two-minutes model on the same resampled games as the app's 50 refits.

    uv run python -m nfl.endgame_draws        # the shipped fit and 50 refits, ~8 minutes

Needs the refits from `nfl.draws`. Written to the git-ignored raw folder; `nfl.export_web` packs
them for the app.
"""

import json
import os
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import polars as pl

from nfl import endgame
from nfl.draws import DRAWS, THREADS, folder, resample

WORKERS = 3  # each holds about 2 GB


def paths(number: int) -> tuple[Path, Path]:
    """The table and the weights of one refit. Number -1 is the shipped fit."""
    name = "shipped" if number < 0 else f"{number:03}"
    return folder() / f"endgame-{name}.npy", folder() / f"endgame-{name}.json"


def saved(number: int) -> endgame.Adjusted:
    table, weights = paths(number)
    return endgame.Adjusted(
        endgame.Endgame(np.load(table), {}), np.array(json.loads(weights.read_text()))
    )


def prepare() -> None:
    """The plays every refit draws from, through 2025."""
    from nfl.download import RAW
    from nfl.endgame_check import late
    from nfl.fourth import data as fourth_data
    from nfl.wp.data import SEALED_FROM, build_tables, load_plays
    from nfl.wp.engine import FIRST_SEASON

    plays = load_plays(RAW, tuple(dict.fromkeys([*fourth_data.EXTRA, *endgame.EXTRA])))
    tables = build_tables(plays).seasons(FIRST_SEASON, SEALED_FROM - 1)
    kicks = fourth_data.build_tables(plays).seasons(FIRST_SEASON, SEALED_FROM - 1).field_goals
    seen = tables.first_downs.filter(late(tables.first_downs))
    ids = tables.games["game_id"].to_list()
    (folder() / "endgame-plays.pkl").write_bytes(
        pickle.dumps((endgame.late_plays(plays), kicks, seen, ids))
    )


def _repeated(rows: pl.DataFrame, draws: dict[str, int]) -> pl.DataFrame:
    """Each row as many times as its game was drawn, still in order."""
    times = [draws.get(g, 0) for g in rows["game_id"].to_list()]
    return rows[np.repeat(np.arange(rows.height), times)]


def fit_one(number: int) -> int:
    from nfl.wp import engine as wp
    from nfl.wp import first_down as fd
    from nfl.wp.data import SEALED_FROM

    table, weights = paths(number)
    if table.exists() and weights.exists():
        return number
    rows, kicks, seen, ids = pickle.loads((folder() / "endgame-plays.pkl").read_bytes())
    win = wp.load() if number < 0 else wp.load(folder() / f"wp-{number:03}.json")
    if number >= 0:
        draws = resample(ids, number)
        rows, kicks, seen = (_repeated(d, draws) for d in (rows, kicks, seen))
    model = endgame.fit(rows, kicks, win.kickoffs, win.tries, SEALED_FROM)
    ours = endgame.Adjusted.fit(model, fd.inputs(seen), seen["won"].to_numpy())
    np.save(table, model.first_down)
    weights.write_text(json.dumps([float(w) for w in ours.weights]))
    return number


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = str(THREADS)
    count = int(sys.argv[1]) if len(sys.argv) > 1 else DRAWS
    if not (folder() / "endgame-plays.pkl").exists():
        prepare()
    with ProcessPoolExecutor(WORKERS) as pool:
        for done in pool.map(fit_one, range(-1, count)):
            print("fit", done, flush=True)
