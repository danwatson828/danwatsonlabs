import pytest

from nba.playoffs_export import rounds_reached


def series(home, away, home_wins, away_wins, season=2024):
    """Games of one series as (season, home, away, home score, away score) rows."""
    game = {"season": season, "home": home, "away": away}
    won = [{**game, "home_score": 110, "away_score": 100}] * home_wins
    lost = [{**game, "home_score": 100, "away_score": 110}] * away_wins
    return won + lost


def bracket(season=2024):
    """A full bracket: 16 teams, the first-named team wins each series."""
    games = []
    east = ["E1", "E8", "E4", "E5", "E3", "E6", "E2", "E7"]
    west = ["W1", "W8", "W4", "W5", "W3", "W6", "W2", "W7"]
    for conf in (east, west):
        for i in range(0, 8, 2):
            games += series(conf[i], conf[i + 1], 4, 2, season)
        games += series(conf[0], conf[2], 4, 3, season)
        games += series(conf[4], conf[6], 4, 1, season)
        games += series(conf[0], conf[4], 4, 0, season)
    games += series("E1", "W1", 4, 3, season)
    return games


def test_rounds_count_series_won():
    out = rounds_reached(bracket())
    assert out["2024"]["E1"] == 5  # champion
    assert out["2024"]["W1"] == 4  # lost the Finals
    assert out["2024"]["E3"] == 3  # lost the conference finals
    assert out["2024"]["E4"] == 2  # lost in round 2
    assert out["2024"]["E8"] == 1  # lost in round 1


def test_every_round_has_the_right_number_of_teams():
    out = rounds_reached(bracket())["2024"]
    for round_, n in [(1, 16), (2, 8), (3, 4), (4, 2), (5, 1)]:
        assert sum(1 for r in out.values() if r >= round_) == n


def test_single_play_in_games_labeled_playoff_are_not_series():
    # A play-in loser that the source tags as a playoff game never reached round 1.
    games = bracket() + series("E7", "X9", 1, 0) + series("X9", "X10", 0, 1)
    out = rounds_reached(games)["2024"]
    assert "X9" not in out and "X10" not in out


def test_stops_when_a_bracket_is_incomplete():
    games = [g for g in bracket() if not (g["home"] == "E1" and g["away"] == "W1")]
    with pytest.raises(SystemExit):
        rounds_reached(games)
