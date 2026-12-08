from nba.profiles_export import (
    MIN_MINUTES,
    absences,
    build_lines,
    build_profile,
    match_ids,
    merge_current,
    on_off,
    recent_games,
    refresh,
    season_status,
)


def g(
    date,
    *,
    season=2025,
    game_type="regular",
    team="DEN",
    opp="LAL",
    minutes=30.0,
    dnp=False,
    pts=20,
    pm=5,
    team_score=110,
    opp_score=100,
    period=4,
    usg=0.25,
    game_id=None,
):
    return {
        "game_id": game_id or hash(date) % 10_000_000,
        "date": date,
        "season": season,
        "game_type": game_type,
        "team": team,
        "opp": opp,
        "is_home": True,
        "minutes": 0.0 if dnp else minutes,
        "is_dnp": dnp,
        "fgm": 8,
        "fga": 15,
        "fg3m": 2,
        "fg3a": 5,
        "ftm": 2,
        "fta": 3,
        "oreb": 1,
        "dreb": 6,
        "reb": 7,
        "ast": 5,
        "stl": 1,
        "blk": 1,
        "tov": 2,
        "pf": 2,
        "pts": 0 if dnp else pts,
        "pm": None if dnp else pm,
        "team_score": team_score,
        "opp_score": opp_score,
        "period": period,
        "usg": None if dnp else usg,
        "pie": None if dnp else 0.1,
        "ortg": None if dnp else 115.0,
        "drtg": None if dnp else 110.0,
        "ast_pct": None if dnp else 0.2,
        "oreb_pct": None if dnp else 0.05,
        "dreb_pct": None if dnp else 0.15,
        "reb_pct": None if dnp else 0.1,
        "tov_ratio": None if dnp else 0.1,
        "pace": None if dnp else 100.0,
    }


def test_lines_split_regular_and_playoffs_and_skip_dnp_box_scores():
    games = [
        g("2025-11-01"),
        g("2025-11-03", dnp=True),
        g("2026-04-20", game_type="playoff", pts=30),
    ]
    lines = build_lines(games)
    reg = next(x for x in lines if x["type"] == "regular")
    po = next(x for x in lines if x["type"] == "playoff")
    assert reg["gp"] == 1
    assert reg["rostered"] == 2
    assert reg["pts"] == 20
    assert po["pts"] == 30


def test_line_team_is_where_he_played_most_minutes():
    games = [g("2025-11-01", team="NYK", minutes=10), g("2025-12-01", team="TOR", minutes=35)]
    [line] = build_lines(games)
    assert line["team"] == "TOR"
    assert line["teams"] == 2


def test_advanced_stats_are_minute_weighted():
    games = [g("2025-11-01", minutes=30, usg=0.30), g("2025-11-03", minutes=10, usg=0.10)]
    [line] = build_lines(games)
    assert abs(line["adv"]["usg"] - 0.25) < 1e-9


def test_play_in_and_cup_final_are_left_out():
    games = [g("2026-04-15", game_type="play_in"), g("2025-12-16", game_type="cup_final")]
    assert build_lines(games) == []


def test_on_off_splits_team_margin_into_his_minutes_and_the_rest():
    # Team +10 over 48 minutes; +5 in his 30 minutes leaves +5 in the other 18.
    games = [g("2025-11-01", minutes=30, pm=5, team_score=110, opp_score=100)]
    o = on_off(games)
    assert o["onMin"] == 30
    assert o["onPm"] == 5
    assert o["offMin"] == 18
    assert o["offPm"] == 5


def test_on_off_counts_overtime_minutes():
    games = [g("2025-11-01", minutes=40, pm=0, team_score=120, opp_score=118, period=5)]
    assert on_off(games)["offMin"] == 13


def test_on_off_is_missing_when_plus_minus_is_mostly_missing():
    games = [g("2025-11-01", pm=None), g("2025-11-02", pm=None), g("2025-11-03")]
    assert on_off(games) is None


def test_with_and_without_uses_games_he_sat_while_rostered():
    games = [
        g("2025-11-01", team_score=110, opp_score=100),
        g("2025-11-03", dnp=True, team_score=95, opp_score=105),
    ]
    o = on_off(games)
    assert o["withGames"] == 1 and o["withMargin"] == 10
    assert o["withoutGames"] == 1 and o["withoutMargin"] == -10


def test_absences_are_runs_of_three_or_more_missed_games():
    dates = [f"2025-11-{d:02d}" for d in range(1, 9)]
    games = [g(d, dnp=d in dates[2:6]) for d in dates]
    [a] = absences(games)
    assert a == {
        "season": 2025,
        "team": "DEN",
        "from": dates[2],
        "to": dates[5],
        "games": 4,
        "reason": None,
    }


def test_absences_give_the_reason_most_of_the_games_gave():
    dates = [f"2026-11-{d:02d}" for d in range(1, 8)]
    reasons = [None, "Left ankle (sprain)", "Left ankle (sprain)", "Coach's decision", None]
    games = [
        g(d, season=2026, dnp=0 < i < 6) | {"reason": reasons[i - 1] if 0 < i < 6 else None}
        for i, d in enumerate(dates)
    ]
    [a] = absences(games)
    assert a["games"] == 5
    assert a["reason"] == "Left ankle (sprain)"


def test_absences_break_a_tie_with_the_latest_reason():
    dates = [f"2026-11-{d:02d}" for d in range(1, 5)]
    games = [
        g(dates[0], season=2026, dnp=True) | {"reason": "Rest"},
        g(dates[1], season=2026, dnp=True) | {"reason": "Illness"},
        g(dates[2], season=2026, dnp=True) | {"reason": None},
        g(dates[3], season=2026),
    ]
    assert absences(games)[0]["reason"] == "Illness"


def test_short_absences_are_ignored():
    games = [g("2025-11-01"), g("2025-11-02", dnp=True), g("2025-11-03", dnp=True), g("2025-11-04")]
    assert absences(games) == []


def test_recent_games_are_the_last_ten_he_played_newest_first():
    games = [g(f"2025-11-{d:02d}", pts=d) for d in range(1, 15)] + [g("2025-11-20", dnp=True)]
    r = recent_games(games)
    assert len(r) == 10
    assert r[0]["date"] == "2025-11-14"
    assert r[0]["pts"] == 14


def test_season_status_reads_a_season_in_progress():
    s = season_status(2026, 369)
    assert s == {"season": 2026, "gamesPlayed": 369, "progress": 0.3, "complete": False}


def test_season_status_knows_short_seasons():
    assert season_status(2020, 1080)["complete"] is True
    assert season_status(2025, 1230)["progress"] == 1.0


def test_match_ids_pairs_espn_athletes_with_database_players_by_name():
    espn = {"10": "Nikola Jokić", "11": "Nic Claxton", "12": "Rookie Guy", "13": "Shared Name"}
    database = [
        (1, "Nikola Jokic"),
        (2, "Nicolas Claxton"),
        (3, "Shared Name"),
        (4, "Shared Name"),
    ]
    # Two database players with one name: no guess.
    assert match_ids(espn, database) == {"10": 1, "11": 2}


def test_merge_current_replaces_the_season_with_espn_games_and_keeps_history():
    history = {
        1: [g("2025-03-01", season=2025), g("2026-10-25", season=2026, pts=99)],
    }
    current = [
        g("2026-11-01", season=2026, pts=31) | {"espn_id": "10", "name": "A", "position": "C"},
        g("2026-11-01", season=2026, pts=12) | {"espn_id": "12", "name": "Rookie", "position": "G"},
    ]
    games, bios = merge_current(history, current, {"10": 1})
    assert [x["pts"] for x in games[1]] == [20, 31]
    # A player the database doesn't have gets a profile keyed by his negative ESPN id.
    assert [x["pts"] for x in games[-12]] == [12]
    assert bios[-12]["full_name"] == "Rookie"
    assert bios[-12]["position"] == "G"
    assert 1 not in bios


def _espn(row, espn_id, name="A", position="C"):
    return row | {"espn_id": espn_id, "name": name, "position": position}


def _export(history, current, database):
    """What the full export writes, for a small league: one profile per database player."""
    ids = match_ids({r["espn_id"]: r["name"] for r in current["rows"]}, database)
    games, _ = merge_current(history, current["rows"], ids)
    by_id = {pid: eid for eid, pid in ids.items()}
    return {
        "databaseNames": [list(x) for x in database],
        "players": [
            {
                **build_profile(
                    {"player_id": pid, "full_name": name, "position": "C"}
                    | dict.fromkeys(
                        (
                            "height_raw",
                            "height_inches",
                            "weight_lbs",
                            "jersey_number",
                            "college",
                            "country",
                            "draft_year",
                            "draft_round",
                            "draft_number",
                        )
                    ),
                    games.get(pid, []),
                ),
                "injury": None,
                "espnId": by_id.get(pid),
            }
            for pid, name in database
        ],
    }


def _current(rows, injuries=None):
    return {
        "season": 2026,
        "asOf": max(r["date"] for r in rows),
        "rows": rows,
        "injuries": injuries or {},
        **dict.fromkeys(
            ("source", "sourceUrl", "games", "injuriesUpdated", "estimated", "notEstimated")
        ),
    }


def test_refresh_brings_the_season_under_way_up_to_date_and_keeps_history():
    history = {1: [g("2025-03-01", season=2025, pts=20)]}
    database = [(1, "Star Player")]
    first = _current([_espn(g("2026-11-01", season=2026, pts=31), "10", "Star Player")])
    data = _export(history, first, database)
    later = _current(
        [
            _espn(g("2026-11-01", season=2026, pts=31), "10", "Star Player"),
            _espn(g("2026-11-03", season=2026, pts=0, dnp=True), "10", "Star Player"),
            _espn(g("2026-11-05", season=2026, pts=0, dnp=True), "10", "Star Player"),
            _espn(g("2026-11-07", season=2026, pts=0, dnp=True), "10", "Star Player"),
        ],
        {"10": {"name": "Star Player", "status": "Out", "comment": "a note", "returnDate": None}},
    )
    out, pending = refresh(data, later)
    p = out["players"][0]
    lines = [(x["season"], x["gp"], x["rostered"]) for x in p["lines"]]
    assert lines == [(2025, 1, 1), (2026, 1, 4)]
    assert [(a["from"], a["games"]) for a in p["absences"]] == [("2026-11-03", 3)]
    assert [r["date"] for r in p["recent"]] == ["2026-11-01", "2025-03-01"]
    # The report's facts only: ESPN's written note and the name stay out.
    assert p["injury"] == {"status": "Out", "returnDate": None}
    assert p["espnId"] == "10"
    assert out["latestSeason"]["season"] == 2026
    assert pending == 0


def test_refresh_is_what_the_full_export_would_write():
    history = {1: [g("2025-03-01", season=2025)], 2: [g("2025-03-02", season=2025, team="BOS")]}
    database = [(1, "Star Player"), (2, "Other Guy")]
    rows = [
        _espn(g("2026-11-01", season=2026, pts=31), "10", "Star Player"),
        _espn(g("2026-11-02", season=2026, team="BOS"), "20", "Other Guy"),
    ]
    full = _export(history, _current(rows), database)
    out, _ = refresh(_export(history, _current(rows[:1]), database), _current(rows))
    assert out["players"] == full["players"]


def test_refresh_adds_rookies_past_the_minutes_bar_and_leaves_database_players_for_later():
    database = [(1, "Star Player"), (2, "Bench Veteran")]
    star = _espn(g("2026-11-01", season=2026), "10", "Star Player")
    data = _export({}, _current([star]), database)
    data["players"] = data["players"][:1]  # the veteran had no profile: too few minutes before
    games = MIN_MINUTES // 30 + 1
    rows = [
        _espn(g(f"2026-11-{d:02d}", season=2026), eid, name, "G")
        for d in range(1, games + 1)
        for eid, name in (("30", "New Rookie"), ("20", "Bench Veteran"))
    ]
    out, pending = refresh(data, _current(rows))
    ids = [p["id"] for p in out["players"]]
    assert ids == [-30, 1]
    rookie = out["players"][0]
    assert (rookie["name"], rookie["position"], rookie["espnId"]) == ("New Rookie", "G", "30")
    # The veteran has seasons only the database knows: he waits for the next full export.
    assert pending == 1
