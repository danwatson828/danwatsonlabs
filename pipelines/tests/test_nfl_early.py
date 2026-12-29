"""The run and pass tables behind Gamecall's first to third downs."""

import numpy as np
import polars as pl

from nfl import early


def _table(**change) -> pl.DataFrame:
    row = {
        "game_id": "a", "season": 2020, "down": 1.0, "to_go": 10.0, "yards_to_goal": 60.0,
        "play": 1, "kind": "gain", "gain": 5.0, "returned": False, "seconds": 30.0, "qtr": 1,
        "score_diff": 0.0, "half_seconds": 1500.0, "timeouts": 3.0,
    }  # fmt: skip
    kinds = ["gain", "lost", "incomplete", "flag"]
    rows = [
        {**row, "game_id": g, "yards_to_goal": float(spot), "play": p, "kind": k,
         "qtr": q, "half_seconds": t, "score_diff": d, "timeouts": o, "gain": float(gain)}
        for g in ("a", "b") for spot in (3, 8, 15, 60) for p in (0, 1) for k in kinds
        for gain in early.GAINS + [-20]
        # One situation for each pace.
        for q, t, d, o in ((1, 1500, 0, 3), (4, 500, -3, 3), (4, 200, 3, 3), (2, 100, 0, 3),
                           (2, 100, 0, 0), (2, 5, 0, 3), (2, 5, 0, 0), (4, 100, 3, 3))
    ]  # fmt: skip
    return pl.DataFrame(rows)


def test_shares_add_up_and_a_game_drawn_twice_counts_twice():
    table = _table()
    # Every down and distance needs a play for the usual share of passes.
    rest = [
        table.with_columns(down=pl.lit(float(d)), to_go=pl.lit(float(n)))
        for d in early.DOWNS
        for n in [*early.DISTANCES, 20]
    ]
    table = pl.concat(rest)
    once, twice = early.fit(table), early.fit(table, {"a": 1, "b": 1})
    only = early.fit(table, {"a": 2, "b": 1})
    assert np.allclose(np.sum(once["chance"], axis=-1), 1e4, atol=20)
    assert once["chance"] == twice["chance"]
    assert np.shape(only["chance"]) == (2, 3, 8, 4, early.WIDTH)
    runs = table.filter((pl.col("game_id") == "b") | (pl.col("play") == 0))
    assert early.fit(runs)["passes"][0][0][5] == 0.333
    assert early.fit(runs, {"a": 1, "b": 2})["passes"][0][0][5] == 0.4
