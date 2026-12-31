"""The 2026 test names the exact files it will judge."""

import hashlib

import numpy as np
import polars as pl

from nfl.season_plan import OUT, by_chance
from nfl.wp.engine import MODEL
from nfl.wp.evaluate import Games

PLAN = OUT.with_suffix(".md")


def test_the_plan_names_the_fitted_files_as_they_are():
    lines = [r for r in PLAN.read_text().splitlines() if r.startswith("| 20")]
    root = MODEL.parent
    for path in (MODEL, root / "fourth-down.json", root / "gamecall/endgame.bin.gz"):
        latest = [r for r in lines if f"`data/nfl/{path.relative_to(root)}`" in r][-1]
        now = hashlib.sha256(path.read_bytes()).hexdigest()
        assert now in latest, f"{path.name} changed: add a line to {PLAN.name} saying why"


def test_a_perfect_model_shows_some_error_by_luck_and_less_on_more_games():
    rng = np.random.default_rng(1)

    def chance(games: int) -> tuple[float, float]:
        p = np.repeat(rng.uniform(0.05, 0.95, games), 20)
        won = np.repeat(rng.random(games) < p[::20], 20).astype(float)
        return by_chance(Games(pl.Series(np.repeat(np.arange(games), 20))), p, won)

    few, many = chance(200), chance(3200)
    assert 0 < many[0] < few[0] and few[0] < few[1]
