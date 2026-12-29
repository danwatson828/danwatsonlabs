"""Refit the whole fourth-down engine on resampled sets of games, for the preview's ranges.

    uv run python -m nfl.draws            # 50 draws, a few minutes

Each draw picks as many games as there are, with replacement, then refits win probability and all
three outcome models on that same pick. Draw `i` depends only on the seed and `i`, so asking for
more draws later keeps the earlier ones. Written to the git-ignored raw folder; `nfl.export_web`
packs them for the app.
"""

import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

SEED, DRAWS = 2026, 50
WORKERS, THREADS = 4, 2  # threads are fixed because boosted trees can differ in the last digit


def resample(game_ids: list[str], number: int, seed: int = SEED) -> dict[str, int]:
    """How many times each game was drawn, in draw `number`. Games never drawn are left out."""
    ids = sorted(set(game_ids))
    even = np.full(len(ids), 1 / len(ids))
    picks = np.random.default_rng([seed, number]).multinomial(len(ids), even)
    return {g: int(n) for g, n in zip(ids, picks, strict=True) if n}


def folder() -> Path:
    from nfl.download import RAW

    return RAW / f".draws-{SEED}"


_tables = None


def _load() -> None:
    global _tables
    from nfl.download import RAW
    from nfl.fourth import data as fourth
    from nfl.wp import data as wp
    from nfl.wp.engine import FIRST_SEASON

    plays = fourth.load_plays(RAW)
    last = wp.SEALED_FROM - 1
    _tables = (
        wp.build_tables(plays).seasons(FIRST_SEASON, last),
        fourth.build_tables(plays).seasons(FIRST_SEASON, last),
    )


def _fit(number: int) -> int:
    from nfl.fourth.engine import fit as fit_fourth
    from nfl.wp.engine import fit as fit_wp

    wp_tables, fourth_tables = _tables
    draws = resample(wp_tables.games["game_id"].to_list(), number)
    fit_wp(wp_tables, draws).save(folder() / f"wp-{number:03}.json")
    fit_fourth(fourth_tables, draws).save(folder() / f"fourth-{number:03}.json")
    return number


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = str(THREADS)
    from nfl.download import RAW, verify_inputs

    verify_inputs(RAW)
    folder().mkdir(exist_ok=True)
    count = int(sys.argv[1]) if len(sys.argv) > 1 else DRAWS
    with ProcessPoolExecutor(WORKERS, initializer=_load) as pool:
        for done in pool.map(_fit, range(count)):
            print("draw", done, flush=True)
