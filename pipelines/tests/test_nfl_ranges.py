"""The simulator behind the range test, and how the ranges are counted."""

import json

import numpy as np
import polars as pl
import pytest

from nfl import overtime_ranges, ranges
from nfl.fourth import engine as fourth
from nfl.simulate import Games, World, season_tables, true_chance
from nfl.wp import drives
from nfl.wp import engine as wp


@pytest.fixture(scope="module")
def world() -> World:
    return World.shipped()


def _state(**change) -> dict:
    return {
        "kind": "fourth_down", "season": 2025, "quarter": 4, "seconds_left": 300.0,
        "score_diff": 0, "favored_by": 0.0, "total": 45.0, "yards_to_goal": 50, "yards_to_go": 4,
        "roof": "outdoors", "home": 1.0, "timeouts": 3, "opponent_timeouts": 3,
        "receives_second_half": None,
    } | change  # fmt: skip


def _schedule(n: int = 600) -> pl.DataFrame:
    season = [1999 + i % 27 for i in range(n)]
    return pl.DataFrame(
        {
            "game_id": [f"{y}_{i:04}" for i, y in enumerate(season)],
            "season": season,
            "season_type": ["POST" if i % 20 == 0 else "REG" for i in range(n)],
            "spread_line": [float(i % 15 - 6) for i in range(n)],
            "total_line": 44.0,
            "roof": "outdoors",
            "location": "Home",
        }
    )


def test_evenly_matched_teams_win_half_the_time_and_favorites_win_more(world):
    rng = np.random.default_rng(1)
    even = Games(world, {"favored": np.zeros(20_000)}, rng).play()
    better = Games(world, {"favored": np.full(20_000, 7.0)}, rng).play()
    assert even.mean() == pytest.approx(0.5, abs=0.015)
    # NFL teams favored by a touchdown have won about 73% of the time.
    assert better.mean() == pytest.approx(0.73, abs=0.03)


def test_the_truth_depends_on_the_choice(world):
    rng = np.random.default_rng(2)
    # Down 3 with 5 seconds left at the 10: a kick usually ties it, and a punt loses.
    last = _state(seconds_left=5.0, score_diff=-3, yards_to_goal=10)
    kick, error = true_chance(world, last, 1, 20_000, rng)
    punt, _ = true_chance(world, last, 2, 20_000, rng)
    assert kick == pytest.approx(0.48, abs=0.05) and error < 0.004
    assert punt < 0.01
    # Down 2 after a touchdown with no time to answer, only going for two helps.
    after = _state(kind="touchdown", seconds_left=2.0, score_diff=-2)
    assert true_chance(world, after, 0, 20_000, rng)[0] < 0.05
    assert true_chance(world, after, 1, 20_000, rng)[0] > 0.2


def test_simulated_seasons_fit_like_real_ones(world):
    """The real fitting code runs on them unchanged, so the tables have what it needs."""
    games = _schedule()
    wp_tables, fourth_tables = season_tables(world, games, np.random.default_rng(3))
    first = wp_tables.first_downs
    assert first["game_id"].n_unique() == games.height
    outcomes = first["drive_outcome"].value_counts(normalize=True)
    share = dict(outcomes.iter_rows())
    assert 0.25 < share["touchdown"] < 0.42 and 0.14 < share["field_goal"] < 0.25
    rows = ranges.situations()
    got = ranges.values(wp.fit(wp_tables), fourth.fit(fourth_tables), rows)
    for i, row in enumerate(rows):
        names = ranges.CHOICES[row["kind"]]
        legal = [names.index(c) for c in ranges.legal(row)]
        assert np.isfinite(got[i, legal]).all()
        assert ((got[i, legal] >= 0) & (got[i, legal] <= 1)).all()


def test_ranges_come_from_the_order_of_the_refits():
    # 39 refits: 2/40 of the chance is below the 2nd, 2/40 above the 38th.
    assert np.ravel(ranges.each(np.arange(1.0, 40)[None])) == pytest.approx([2, 38])
    assert np.ravel(ranges.joint(np.arange(1.0, 40)[:, None])) == pytest.approx([2, 38])
    rng = np.random.default_rng(4)
    refits, future = rng.normal(size=(20_000, 50)), rng.normal(size=20_000)
    low, high = ranges.each(refits)
    assert ((low <= future) & (future <= high)).mean() == pytest.approx(0.9, abs=0.008)
    low, high = np.quantile(refits, [0.05, 0.95], axis=1)  # why numpy's default won't do
    assert ((low <= future) & (future <= high)).mean() < 0.875


def test_joint_ranges_hold_together():
    rng = np.random.default_rng(5)
    both = 0
    for _ in range(3000):
        low, high = ranges.joint(rng.normal(size=(50, 2)))
        new = rng.normal(size=2)
        both += ((low <= new) & (new <= high)).all()
    assert both / 3000 == pytest.approx(0.9, abs=0.02)


def test_the_clear_or_close_rule():
    noise = np.linspace(-0.02, 0.02, 39)[:, None] * np.array([0, 1, 0.1])
    clear = np.array([0.5, 0.4, 0.45])
    assert ranges.label(clear, clear + noise)[:2] == (0, [0])
    close = np.array([0.5, 0.49, 0.45])
    assert ranges.label(close, close + noise)[:2] == (0, [0, 1])
    # Under half a point is close however sure, and a kick that isn't legal is left out.
    small = np.array([0.5, np.nan, 0.496])
    assert ranges.label(small, np.tile(small, (39, 1)))[:2] == (0, [0, 2])


def test_model_error_widens_the_ranges():
    main = np.array([0.5, 0.47, 0.4])
    same = np.tile(main, (39, 1))
    assert ranges.label(main, same)[1] == [0]
    _, near, (_, low, high) = ranges.label(main, same, margin=4)
    assert near == [0, 1]
    assert (low[0], high[0]) == pytest.approx((-0.01, 0.07))
    # The same margin counts for less once the game is nearly decided.
    won = np.array([0.95, 0.92, 0.91])
    assert ranges.label(won, np.tile(won, (39, 1)), margin=4)[1] == [0]


def test_which_margin_a_situation_gets():
    for change, part in (
        ({"quarter": 2, "seconds_left": 30.0}, "earlier"),
        ({"seconds_left": 301.0}, "fourth_quarter"),
        ({"score_diff": -9}, "fourth_quarter"),
        ({"score_diff": -8}, "late_and_close"),
    ):
        assert ranges.part_of_game(_state(**change)) == part


def test_the_published_report_matches_the_code():
    found = json.loads(ranges.OUT.read_text())
    assert found["margins"] == ranges.MARGIN
    assert min(found["after"]["all"][k]["held"] for k in ("gaps_held", "wins_held")) >= 0.88


def test_counting_what_held():
    main, true = np.zeros((10, 1)), np.array([1.0])
    low, high = np.full((10, 1), -2.0), np.full((10, 1), 0.5)
    assert ranges.held(low, high, true)["held"] == 0
    assert ranges.widening(main, low, high, true) == pytest.approx(2)


def test_the_simulator_starts_overtime_where_it_is_told(world):
    rng = np.random.default_rng(6)
    near = _state(quarter=5, seconds_left=400.0, yards_to_goal=8, yards_to_go=8)

    def kick(**change) -> float:
        return true_chance(world, near | change, 1, 20_000, rng)[0]

    # Any score wins, so a short kick nearly settles it. On the first possession it's answered.
    assert kick(possession=3) > 0.95
    assert 0.55 < kick(possession=1) < 0.85
    # Down 3 the kick ties it. Down 7 it's lost.
    assert 0.25 < kick(possession=2, score_diff=-3) < 0.5
    assert kick(possession=2, score_diff=-7) < 0.03


def test_the_overtime_report_matches_the_code():
    found = json.loads(overtime_ranges.OUT.read_text())
    assert found["margins"] == overtime_ranges.MARGIN
    for part, shown in found["labels"].items():
        held = (found["after"][part][k]["held"] for k in ("gaps_held", "wins_held"))
        assert shown == (min(held) >= overtime_ranges.HOLDS)


def test_the_drives_fit_that_ships_passed_its_rule():
    found = json.loads(drives.OUT.read_text())
    assert found["ships"] and all(found["split_and_finished"]["passes"].values())
