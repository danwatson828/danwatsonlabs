"""What can one season tell us? Planning numbers for the sealed 2026 test.

    uv run python -m nfl.season_plan     # half a minute; writes docs/evals/nfl-2026-plan.json

Scores each season from 2014 to 2023 on its own, with models fitted on seasons before it, to see how
far chance alone moves the numbers in a single season. Nothing after 2023 is scored, and nothing is
chosen here but the size of the test. The plan itself: docs/evals/nfl-2026-plan.md
"""

import json

import numpy as np
import polars as pl

from nfl.download import RAW
from nfl.wp import data as wp_data
from nfl.wp.engine import FIRST_SEASON, MODEL
from nfl.wp.evaluate import BIN, Games, losses
from nfl.wp.first_down import fit_first_down, inputs, with_clock_rules

ORIGINS = ((2013, 2014, 2017), (2017, 2018, 2021), (2021, 2022, 2023))
THEIRS = "vegas_wp"
OUT = MODEL.parents[2] / "docs/evals/nfl-2026-plan.json"


def by_chance(games: Games, p: np.ndarray, won: np.ndarray) -> tuple[float, float]:
    """The calibration error a perfect model would show on these games: its average, and the level
    it would pass one time in twenty. In points."""
    bins = np.minimum((p / BIN).astype(int), round(1 / BIN) - 1)
    gaps = [np.where(bins == b, p - won, 0.0) for b in np.unique(bins)]
    noise = sum(np.abs(games.sums(g) - g.sum()) for g in gaps) / len(p)
    return 100 * float(noise.mean()), 100 * float(np.quantile(noise, 0.95))


def one_season(rows: pl.DataFrame, p: np.ndarray) -> dict:
    won, theirs, games = rows["won"].to_numpy(), rows[THEIRS].to_numpy(), Games(rows["game_id"])
    gap = losses(p, won) - losses(theirs, won)
    low, high = games.mean_range(gap)
    chance, limit = by_chance(games, p, won)
    return {
        "season": int(rows["season"][0]), "games": int(games.n), "first_downs": rows.height,
        "calibration": games.calibration(p, won)[0], "by_chance": chance, "limit": limit,
        "half_width": (high - low) / 2,
    }  # fmt: skip


def main() -> None:
    plays = wp_data.load_plays(RAW, (THEIRS,))
    tables = wp_data.build_tables(plays.filter(pl.col("season") <= 2023), (THEIRS,))
    out = []
    for last, a, b in ORIGINS:
        model = fit_first_down(tables.seasons(FIRST_SEASON, last).first_downs)
        first = tables.seasons(a, b).first_downs.drop_nulls([THEIRS])
        p = with_clock_rules(model.predict, inputs(first))
        for season in range(a, b + 1):
            m = (first["season"] == season).to_numpy()
            out.append(one_season(first.filter(pl.Series(m)), p[m]))
    mean = {k: float(np.mean([r[k] for r in out])) for k in out[0] if k != "season"}
    body = {"seasons": out, "average": mean}
    OUT.write_text(json.dumps(body, indent=1) + "\n")
    print(json.dumps(body, indent=1))


if __name__ == "__main__":
    main()
