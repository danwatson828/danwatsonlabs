"""The second opinion on players: matching ids, reading the latest ratings, adding up a roster."""

import datetime as dt

import numpy as np
import polars as pl
import pytest

from nba.impact_check import (
    absence_strength,
    margins,
    match_players,
    name_key,
    parse_runs,
    team_rating,
)
from nba.impact_export import FILE_URL, check, latest


def rows(*values):
    cols = ["player_id", "as_of", "o_current_impact", "d_current_impact", "current_impact"]
    return pl.DataFrame(
        [(p, dt.date(2026, 12, d), o, e, t) for p, d, o, e, t in values], schema=cols, orient="row"
    ).with_columns(off_poss=pl.lit(900))


def test_keeps_the_last_date_and_players_on_the_books():
    r = rows((1, 1, 0.0, 0.0, 0.0), (1, 8, 2.0, -0.5, 1.5), (2, 8, 1.0, 1.0, 2.0))
    assert latest(r, {1}) == {"1": [2.0, -0.5, 900]}


def test_refuses_ratings_that_do_not_add_up():
    with pytest.raises(ValueError, match="add up"):
        latest(rows((1, 1, 2.0, 1.0, 1.0)), {1})


def test_matches_by_possessions_and_leaves_out_what_is_unclear():
    theirs = np.array([[5000, 4000], [1000, 0], [1010, 0], [0, 3000]], float)
    ours = np.array([[4950, 4030], [1005, 0], [0, 3010]], float)
    # The second could be either of two players, so he is left out.
    assert match_players(ours, theirs, {}) == {0: 0, 2: 3}
    assert match_players(ours, theirs, {1: 2})[1] == 2


def test_names_and_game_numbers():
    assert name_key("Luka Dončić") == name_key("Luka Doncic")
    assert name_key("Gary Payton II") == "garypayton"
    assert parse_runs("3-5,9") == {3, 4, 5, 9}


def test_a_roster_fills_240_minutes():
    star = {"mpg": 36, "impact": 8.0}
    # 36 minutes at +8, the other 204 at replacement level.
    assert team_rating([star]) == pytest.approx(36 / 48 * 8 - 204 / 48 * 2)
    five = [{"mpg": 30, "impact": 0.0}] * 8
    assert team_rating(five) == 0
    assert absence_strength([]) == -10


def test_margins_adjust_for_opponent_and_home():
    strength, edge = {"A": 6, "B": 0, "C": -6}, 2
    games = [
        ["2025-01-01", h, v, 100 + strength[h] - strength[v] + edge, 100]
        for h in strength
        for v in strength
        if h != v
    ]
    assert margins(games, list("ABC")) == pytest.approx([6, 0, -6])


def test_refuses_to_go_backward():
    old = {"season": 2026, "asOf": "2027-01-01", "players": dict.fromkeys(range(100))}
    check({**old, "asOf": "2027-01-02"}, old)
    with pytest.raises(ValueError, match="older"):
        check({**old, "asOf": "2026-12-31"}, old)
    with pytest.raises(ValueError, match="only 50 players"):
        check({**old, "players": dict.fromkeys(range(50))}, old)


def test_file_address():
    assert FILE_URL.format(2027).endswith(
        "/releases/download/nba_current_impact/nba_current_impact_2027.parquet"
    )
