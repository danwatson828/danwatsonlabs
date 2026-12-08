from nba.draft_history_export import build, recent_slots


def test_build_counts_a_pick_who_never_played_as_four_empty_seasons():
    rows = [(2022, 1, 7, "A", 2022, 72, 980.0), (2022, 1, 7, "A", 2023, 80, 1310.0)]
    picks = [p for p in build(rows, {2022: 2}) if p["year"] == 2022]
    assert picks[0]["seasons"] == [[72, 13.61], [80, 16.38], [0, 0.0], [0, 0.0]]
    empty = {"year": 2022, "pick": 2, "id": None, "name": None, "seasons": [[0, 0.0]] * 4}
    assert picks[1] == empty


def test_recent_slots_say_who_went_where():
    rows = [(2025, 1, 11, "First Pick"), (2025, 5, 12, "Fifth Pick"), (2024, 3, 13, "Third")]
    assert recent_slots(rows) == [
        {"year": 2024, "pick": 3, "id": 13, "name": "Third"},
        {"year": 2025, "pick": 1, "id": 11, "name": "First Pick"},
        {"year": 2025, "pick": 5, "id": 12, "name": "Fifth Pick"},
    ]


def test_recent_slots_drop_a_slot_the_source_gives_two_players():
    rows = [(2024, 7, 21, "One"), (2024, 7, 22, "Two"), (2024, 8, 23, "Three")]
    assert recent_slots(rows) == [{"year": 2024, "pick": 8, "id": 23, "name": "Three"}]
