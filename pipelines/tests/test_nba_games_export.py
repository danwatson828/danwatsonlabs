import pytest

from nba.games_export import compact


def row(season, date, home, away, hs, as_):
    return {
        "season": season,
        "date": date,
        "home": home,
        "away": away,
        "home_score": hs,
        "away_score": as_,
    }


def test_compact_writes_one_row_per_game_by_season():
    rows = [
        row(2024, "2024-10-22", "BOS", "NYK", 132, 109),
        row(2024, "2024-10-22", "LAL", "MIN", 110, 103),
        row(2025, "2025-10-21", "OKC", "HOU", 125, 124),
    ]
    assert compact(rows, expected={2024: 2, 2025: 1}) == {
        "2024": [["2024-10-22", "BOS", "NYK", 132, 109], ["2024-10-22", "LAL", "MIN", 110, 103]],
        "2025": [["2025-10-21", "OKC", "HOU", 125, 124]],
    }


def test_compact_stops_when_a_season_is_short():
    with pytest.raises(SystemExit):
        compact([row(2024, "2024-10-22", "BOS", "NYK", 132, 109)], expected={2024: 1230})
