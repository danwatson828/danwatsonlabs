"""Past games: the arithmetic behind each play's line. Nothing here needs the raw plays."""

import numpy as np
import polars as pl
import pytest

from nfl.games.export import decision, for_home, opens


def test_a_games_changes_add_up_to_its_result():
    t = pl.DataFrame({
        "game_id": ["a"] * 3 + ["b"],
        "has_ball": [True, False, True, False],
        "before": [0.6, 0.3, 0.8, 0.9],  # for the team with the ball
        "won": [1.0, 0.0, 1.0, 1.0],
    })  # fmt: skip
    out = for_home(t)
    assert out["chance"].to_list() == pytest.approx([0.6, 0.7, 0.8, 0.1])
    assert out["change"].to_list() == pytest.approx([0.1, 0.1, 0.2, -0.1])


def test_a_play_beside_a_blank_has_no_change():
    t = pl.DataFrame({
        "game_id": ["a"] * 3, "has_ball": [True] * 3, "before": [0.6, None, 0.8], "won": [1.0] * 3
    })  # fmt: skip
    assert for_home(t)["change"].to_list()[:2] == [None, None]


def test_the_main_tool_opens_a_play_only_if_it_agrees():
    ours = np.array([[0.50, 0.45, np.nan]] * 4)
    tool = np.array([
        [0.505, 0.452, np.nan],  # close, same pick
        [0.52, 0.45, np.nan],  # same pick, too far off
        [0.50, 0.502, np.nan],  # another pick
        [np.nan] * 3,  # overtime or the playoffs
    ])  # fmt: skip
    ours[2] = [0.501, 0.499, np.nan]
    assert opens(ours, tool).tolist() == [True, False, False, False]


def test_a_decision_is_stored_in_whole_numbers():
    row = {"down": 4, "v0": 0.5734, "v1": None, "v2": 0.55, "chosen": 2, "label": "clear",
           "cost": 0.0234, "opens": True, "outcome": "punted", "play_id": 812}  # fmt: skip
    assert decision(row) == [[573, None, 550], 2, 2, 23, 1, "punted", 812]
