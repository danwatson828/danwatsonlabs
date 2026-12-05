from nba.team_export import build_teams


def game(gid, pts_for, pts_against, box_pts=None, poss=100, opp_poss=100):
    return {
        "season": 2025,
        "game_id": gid,
        "team_id": 1,
        "abbreviation": "AAA",
        "full_name": "A Team",
        "pts_for": pts_for,
        "pts_against": pts_against,
        "box_pts": pts_for if box_pts is None else box_pts,
        "poss": poss,
        "opp_poss": opp_poss,
    }


def test_record_margin_and_ratings():
    [t], _ = build_teams([game(1, 110, 100), game(2, 95, 105)])
    assert (t["wins"], t["losses"]) == (1, 1)
    assert t["margin"] == 0
    assert t["offRating"] == 102.5  # 205 points over 200 possessions
    assert t["netRating"] == 0


def test_possessions_average_both_teams():
    [t], _ = build_teams([game(1, 100, 100, poss=98, opp_poss=102)])
    assert t["pace"] == 100


def test_counts_games_where_player_points_miss_the_score():
    _, mismatches = build_teams([game(1, 100, 90, box_pts=98), game(2, 100, 90)])
    assert mismatches == {2025: 1}
