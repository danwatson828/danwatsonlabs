from nba.profiles_export import absences, build_lines, on_off, recent_games, season_status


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
    assert a == {"season": 2025, "team": "DEN", "from": dates[2], "to": dates[5], "games": 4}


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
