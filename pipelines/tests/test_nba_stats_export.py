from nba.stats_export import build_players


def row(pid, season, team_id, minutes, pts=0, name="A Player", season_team=None):
    return {
        "player_id": pid,
        "full_name": name,
        "position": "G",
        "team": "BOS",
        "season": season,
        "team_id": team_id,
        "season_team": season_team or f"T{team_id}",
        "gp": 10,
        "min": minutes,
        "pts": pts,
        "reb": 0,
        "oreb": 0,
        "dreb": 0,
        "pf": 0,
        "ast": 0,
        "stl": 0,
        "blk": 0,
        "tov": 0,
        "fg3m": 0,
        "fga": 0,
        "fta": 0,
        "fgm": 0,
        "ftm": 0,
    }


def test_sums_a_season_split_across_teams():
    [p] = build_players([row(1, 2025, 10, 300, pts=100), row(1, 2025, 20, 200, pts=50)])
    [s] = p["seasons"]
    assert s["teams"] == 2
    assert s["min"] == 500
    assert s["pts"] == 150
    assert s["gp"] == 20


def test_drops_players_without_enough_minutes_in_any_season():
    players = build_players([row(1, 2024, 10, 99), row(1, 2025, 10, 50), row(2, 2025, 10, 100)])
    assert [p["id"] for p in players] == [2]


def test_keeps_seasons_in_order():
    [p] = build_players([row(1, 2025, 10, 500), row(1, 2023, 10, 500)])
    assert [s["season"] for s in p["seasons"]] == [2023, 2025]


def test_season_team_is_where_he_played_most_minutes():
    [p] = build_players(
        [row(1, 2025, 10, 300, season_team="NYK"), row(1, 2025, 20, 500, season_team="TOR")]
    )
    assert p["seasons"][0]["team"] == "TOR"
    assert p["team"] == "BOS"
