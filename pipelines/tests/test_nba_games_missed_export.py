from nba.games_missed_export import build, runs


def test_runs_compress_game_numbers():
    assert runs([3, 4, 5, 9, 12, 13]) == "3-5,9,12-13"
    assert runs([]) == ""


# BOS plays seven of these games and CHI four.
GAMES = [
    (2024, "g1", "2024-10-22", "BOS", "CHI"),
    (2024, "g2", "2024-10-24", "BOS", "MIA"),
    (2024, "g3", "2024-10-26", "CHI", "BOS"),
    (2024, "g4", "2024-10-28", "BOS", "NYK"),
    (2024, "g5", "2024-10-30", "CHI", "MIA"),
    (2024, "g6", "2024-11-01", "BOS", "CHI"),
    (2024, "g7", "2024-11-03", "MIA", "BOS"),
    (2024, "g8", "2024-11-05", "BOS", "MIA"),
]


def test_a_player_on_one_team_all_season_misses_every_game_he_sat():
    # BOS's games in order: g1 g2 g3 g4 g6 g7 g8. He played the 1st, 2nd and 5th.
    apps = [(2024, g, 1, "BOS", 30.0) for g in ("g1", "g2", "g6")]
    out = build(GAMES, apps, min_mpg=12)
    assert out["missed"]["2024"]["BOS"] == {"1": "3-4,6-7"}
    assert out["games"]["2024"]["BOS"] == 7


def test_a_traded_player_counts_only_between_his_first_and_last_game_with_each_team():
    # CHI's 1st and 2nd games (g1, g3), then BOS's 5th and 7th (g6, g8): he sat BOS's 6th (g7).
    apps = [
        (2024, "g1", 2, "CHI", 25.0),
        (2024, "g3", 2, "CHI", 25.0),
        (2024, "g6", 2, "BOS", 25.0),
        (2024, "g8", 2, "BOS", 25.0),
    ]
    out = build(GAMES, apps, min_mpg=12)
    assert out["missed"]["2024"]["BOS"] == {"2": "6"}
    assert "CHI" not in out["missed"]["2024"]


def test_a_player_outside_the_rotation_is_left_out():
    apps = [(2024, "g1", 3, "BOS", 6.0)]
    assert build(GAMES, apps, min_mpg=12)["missed"].get("2024", {}) == {}
