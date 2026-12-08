import pytest

from nba.espn_feed import (
    SCALE,
    estimate_advanced,
    fetch_json,
    game_type,
    injury_facts,
    injury_text,
    local_date,
    name_key,
    nba_code,
    parse_game,
    parse_injuries,
    parse_scoreboard,
    played_numbers,
    schedule,
)

KEYS = [
    "minutes",
    "points",
    "fieldGoalsMade-fieldGoalsAttempted",
    "threePointFieldGoalsMade-threePointFieldGoalsAttempted",
    "freeThrowsMade-freeThrowsAttempted",
    "rebounds",
    "assists",
    "turnovers",
    "steals",
    "blocks",
    "offensiveRebounds",
    "defensiveRebounds",
    "fouls",
    "plusMinus",
]


def athlete(aid, name, stats=None, *, pos="G", dnp=False, reason="COACH'S DECISION", starter=False):
    return {
        "active": False,
        "starter": starter,
        "didNotPlay": dnp,
        "reason": reason,
        "ejected": False,
        "stats": [] if dnp else stats,
        "athlete": {"id": aid, "displayName": name, "position": {"abbreviation": pos}},
    }


#: MIN PTS FG 3PT FT REB AST TO STL BLK OREB DREB PF +/-
LINE = ["36", "30", "11-20", "3-7", "5-6", "8", "6", "3", "2", "1", "2", "6", "2", "+9"]
BENCH = ["12", "4", "2-5", "0-2", "0-0", "2", "1", "1", "0", "0", "0", "2", "1", "-3"]
WING = ["30", "20", "9-15", "2-4", "0-0", "4", "2", "1", "1", "0", "1", "3", "3", "+4"]


def totals(stats):
    """A box score line as counts, for checking the estimates by hand."""
    made = [int(x) for part in stats[2:5] for x in part.split("-")]
    fgm, fga, fg3m, fg3a, ftm, fta = made
    reb, ast, tov, stl, blk, oreb, dreb, pf = (int(x) for x in stats[5:13])
    return {
        "fgm": fgm,
        "fga": fga,
        "fg3m": fg3m,
        "fg3a": fg3a,
        "ftm": ftm,
        "fta": fta,
        "oreb": oreb,
        "dreb": dreb,
        "reb": reb,
        "ast": ast,
        "stl": stl,
        "blk": blk,
        "tov": tov,
        "pf": pf,
        "pts": int(stats[1]),
    }


LINE_TOTALS, WING_TOTALS, BENCH_TOTALS = totals(LINE), totals(WING), totals(BENCH)


def summary(*, periods=4, injured=None, season_type=2, comp_type="STD"):
    """An ESPN summary: home BOS (two who played, one coach's-decision DNP), away GS (one)."""
    home = [
        athlete("1", "Home Star", LINE, starter=True),
        athlete("4", "Home Wing", WING, pos="F", starter=True),
        athlete("2", "Home Sitter", dnp=True),
    ]
    away = [athlete("3", "Away Guy", BENCH, pos="F")]
    return {
        "header": {
            "season": {"year": 2027, "type": season_type},
            "competitions": [
                {
                    "id": "401",
                    "date": "2026-12-07T03:30Z",
                    "type": {"abbreviation": comp_type},
                    "status": {"type": {"name": "STATUS_FINAL", "completed": True}},
                    "competitors": [
                        {
                            "homeAway": "home",
                            "score": "112",
                            "team": {"abbreviation": "BOS"},
                            "linescores": [{"displayValue": "25"}] * periods,
                        },
                        {
                            "homeAway": "away",
                            "score": "104",
                            "team": {"abbreviation": "GS"},
                            "linescores": [{"displayValue": "25"}] * periods,
                        },
                    ],
                }
            ],
        },
        "boxscore": {
            "players": [
                {
                    "team": {"abbreviation": "BOS"},
                    "statistics": [{"keys": KEYS, "athletes": home}],
                },
                {
                    "team": {"abbreviation": "GS"},
                    "statistics": [{"keys": KEYS, "athletes": away}],
                },
            ]
        },
        "injuries": [
            {"team": {"abbreviation": "BOS"}, "injuries": injured or []},
            {"team": {"abbreviation": "GS"}, "injuries": []},
        ],
    }


def test_nba_code_maps_espn_abbreviations():
    assert nba_code("GS") == "GSW"
    assert nba_code("NY") == "NYK"
    assert nba_code("SA") == "SAS"
    assert nba_code("NO") == "NOP"
    assert nba_code("UTAH") == "UTA"
    assert nba_code("WSH") == "WAS"
    assert nba_code("BOS") == "BOS"


def test_game_type_from_season_type_and_competition():
    assert game_type(2, "STD") == "regular"
    # The NBA Cup final doesn't count in the standings or a player's season totals.
    assert game_type(2, "CC") == "cup_final"
    assert game_type(3, "STD") == "playoff"
    assert game_type(5, "STD") == "play_in"
    assert game_type(1, "STD") is None


def test_local_date_is_the_eastern_calendar_day():
    # A 10:30 pm Eastern tip is 03:30 UTC the next day; the box score belongs to the 6th.
    assert local_date("2026-12-07T03:30Z") == "2026-12-06"
    assert local_date("2026-12-06T20:30Z") == "2026-12-06"


def event(eid, iso, season_type, *, final, home="BOS", away="GS", scores=("", "")):
    return {
        "id": eid,
        "date": iso,
        "season": {"year": 2027, "type": season_type},
        "competitions": [
            {
                "type": {"abbreviation": "STD"},
                "status": {"type": {"completed": final}},
                "competitors": [
                    {"homeAway": "home", "team": {"abbreviation": home}, "score": scores[0]},
                    {"homeAway": "away", "team": {"abbreviation": away}, "score": scores[1]},
                ],
            }
        ],
    }


def test_parse_scoreboard_lists_each_event():
    sb = {
        "events": [
            event("401", "2026-12-07T03:30Z", 2, final=True, scores=("112", "104")),
            event("402", "2026-10-04T23:00Z", 1, final=False),
        ]
    }
    assert parse_scoreboard(sb) == [
        {
            "id": "401",
            "date": "2026-12-06",
            "type": "regular",
            "final": True,
            "home": "BOS",
            "away": "GSW",
            "homeScore": 112,
            "awayScore": 104,
        },
        {
            "id": "402",
            "date": "2026-10-04",
            "type": None,
            "final": False,
            "home": "BOS",
            "away": "GSW",
            "homeScore": None,
            "awayScore": None,
        },
    ]


def test_schedule_splits_results_from_games_to_come():
    events = [
        e
        for sb in [
            {
                "events": [
                    event("1", "2026-12-07T00:00Z", 2, final=True, scores=("101", "99")),
                    event("2", "2026-10-10T00:00Z", 1, final=True, scores=("90", "80")),
                ]
            },
            {
                "events": [
                    event("3", "2026-12-20T00:00Z", 2, final=False, home="NY", away="SA"),
                    # Cup knockout slots before the matchups are known.
                    event("4", "2026-12-21T00:00Z", 2, final=False, home="TBD", away="SA"),
                ]
            },
        ]
        for e in parse_scoreboard(sb)
    ]
    assert schedule(events) == {
        "played": [["2026-12-06", "BOS", "GSW", 101, 99]],
        "upcoming": [["2026-12-19", "NYK", "SAS"]],
    }


def test_parse_game_reads_every_box_score_line():
    rows = {r["espn_id"]: r for r in parse_game(summary())}
    star = rows["1"]
    assert star["name"] == "Home Star"
    assert star["position"] == "G"
    assert star["game_id"] == "espn:401"
    assert star["date"] == "2026-12-06"
    assert star["season"] == 2026
    assert star["game_type"] == "regular"
    assert (star["team"], star["opp"], star["is_home"]) == ("BOS", "GSW", True)
    assert (star["team_score"], star["opp_score"], star["period"]) == (112, 104, 4)
    assert star["minutes"] == 36
    assert not star["is_dnp"]
    assert star["reason"] is None
    assert (star["fgm"], star["fga"], star["fg3m"], star["fg3a"], star["ftm"], star["fta"]) == (
        11,
        20,
        3,
        7,
        5,
        6,
    )
    assert (star["reb"], star["oreb"], star["dreb"], star["ast"], star["tov"]) == (8, 2, 6, 6, 3)
    assert (star["stl"], star["blk"], star["pf"], star["pts"], star["pm"]) == (2, 1, 2, 30, 9)
    away = rows["3"]
    assert (away["team"], away["opp"], away["is_home"], away["pm"]) == ("GSW", "BOS", False, -3)


def test_parse_game_marks_did_not_play_with_its_reason():
    sitter = {r["espn_id"]: r for r in parse_game(summary())}["2"]
    assert sitter["is_dnp"]
    assert sitter["minutes"] == 0
    assert sitter["reason"] == "Coach's decision"
    assert sitter["pm"] is None
    assert sitter["usg"] is None


def test_parse_game_adds_injured_players_left_off_the_box_score():
    injured = [
        {
            "status": "Out",
            "athlete": {"id": "9", "displayName": "Hurt Guy"},
            "details": {"type": "Shoulder", "detail": "Surgery", "side": "Left"},
        },
        {
            "status": "Out",
            "athlete": {"id": "1", "displayName": "Home Star"},
            "details": {"type": "Ankle"},
        },
        {
            "status": "Day-To-Day",
            "athlete": {"id": "8", "displayName": "Questionable"},
            "details": {"type": "Knee"},
        },
    ]
    rows = {r["espn_id"]: r for r in parse_game(summary(injured=injured))}
    hurt = rows["9"]
    assert hurt["is_dnp"]
    assert hurt["team"] == "BOS"
    assert hurt["reason"] == "Left shoulder (surgery)"
    # A player in the box score keeps his line; only those left off it are added.
    assert not rows["1"]["is_dnp"]
    # Not ruled out and not in the box score: no row, since he may not have been on the roster.
    assert "8" not in rows


def test_parse_game_counts_overtimes_and_skips_preseason():
    assert parse_game(summary(periods=6))[0]["period"] == 6
    assert parse_game(summary(season_type=1)) == []


def test_parse_game_attaches_advanced_estimates_scaled_to_the_official_level():
    star = {r["espn_id"]: r for r in parse_game(summary())}["1"]
    for key in ("usg", "pie", "ast_pct", "oreb_pct", "dreb_pct", "reb_pct", "tov_ratio", "pace"):
        assert star[key] is not None
    raw = estimate_advanced(
        star,
        {k: LINE_TOTALS[k] + WING_TOTALS[k] for k in LINE_TOTALS},
        BENCH_TOTALS,
        game_minutes=48,
    )
    for key, scale in SCALE.items():
        assert star[key] == pytest.approx(raw[key] * scale)
    # Ratings need who was on the floor, which a box score doesn't have.
    assert star["ortg"] is None
    assert star["drtg"] is None


def team(**over):
    base = {
        "fgm": 40,
        "fga": 88,
        "fta": 22,
        "oreb": 10,
        "dreb": 34,
        "reb": 44,
        "ast": 25,
        "stl": 8,
        "blk": 5,
        "tov": 13,
        "pf": 19,
        "pts": 112,
        "ftm": 17,
    }
    return {**base, **over}


def test_estimate_advanced_uses_the_published_formulas():
    p = {
        "minutes": 36,
        "fgm": 11,
        "fga": 20,
        "ftm": 5,
        "fta": 6,
        "oreb": 2,
        "dreb": 6,
        "reb": 8,
        "ast": 6,
        "stl": 2,
        "blk": 1,
        "tov": 3,
        "pf": 2,
        "pts": 30,
    }
    tm = team()
    opp = team(fgm=38, fga=85, fta=20, oreb=9, dreb=36, reb=45, tov=12, pts=104, ftm=16)
    a = estimate_advanced(p, tm, opp, game_minutes=48)
    tm_mp = 240
    # Basketball-Reference glossary, https://www.basketball-reference.com/about/glossary.html
    assert a["usg"] == pytest.approx(
        (20 + 0.44 * 6 + 3) * (tm_mp / 5) / (36 * (88 + 0.44 * 22 + 13))
    )
    assert a["ast_pct"] == pytest.approx(6 / ((36 / (tm_mp / 5)) * 40 - 11))
    assert a["oreb_pct"] == pytest.approx(2 * (tm_mp / 5) / (36 * (10 + 36)))
    assert a["dreb_pct"] == pytest.approx(6 * (tm_mp / 5) / (36 * (34 + 9)))
    assert a["reb_pct"] == pytest.approx(8 * (tm_mp / 5) / (36 * (44 + 45)))
    # NBA.com glossary: turnovers per 100 plays he finished; PIE is his share of the game's
    # events, both teams counted. The database's official per-game PIE counts only the events
    # while he was on the floor, so his share of the minutes stands in for that.
    assert a["tov_ratio"] == pytest.approx(100 * 3 / (20 + 0.44 * 6 + 6 + 3))
    num = 30 + 11 + 5 - 20 - 6 + 6 + 0.5 * 2 + 6 + 2 + 0.5 * 1 - 2 - 3

    def events(t):
        return (
            t["pts"]
            + t["fgm"]
            + t["ftm"]
            - t["fga"]
            - t["fta"]
            + t["dreb"]
            + 0.5 * t["oreb"]
            + t["ast"]
            + t["stl"]
            + 0.5 * t["blk"]
            - t["pf"]
            - t["tov"]
        )

    assert a["pie"] == pytest.approx(num / ((36 / 48) * (events(tm) + events(opp))))
    poss = (88 + 0.44 * 22 - 10 + 13 + 85 + 0.44 * 20 - 9 + 12) / 2
    assert a["pace"] == pytest.approx(48 * poss / 48)


def test_estimate_advanced_scales_pace_to_48_minutes_in_overtime():
    p = {k: 0 for k in ("fgm", "fga", "ftm", "fta", "oreb", "dreb", "reb", "ast", "stl")}
    p |= {"minutes": 40, "blk": 0, "tov": 0, "pf": 0, "pts": 0}
    reg = estimate_advanced(p, team(), team(), game_minutes=48)["pace"]
    ot = estimate_advanced(p, team(), team(), game_minutes=53)["pace"]
    assert ot == pytest.approx(reg * 48 / 53)


def test_estimate_advanced_leaves_out_what_it_cannot_divide():
    p = {k: 0 for k in ("fgm", "fga", "ftm", "fta", "oreb", "dreb", "reb", "ast", "stl")}
    p |= {"minutes": 0, "blk": 0, "tov": 0, "pf": 0, "pts": 0}
    a = estimate_advanced(p, team(), team(), game_minutes=48)
    assert a["usg"] is None
    assert a["tov_ratio"] is None


def test_parse_injuries_reads_the_league_report():
    report = {
        "injuries": [
            {
                "displayName": "Oklahoma City Thunder",
                "injuries": [
                    {
                        "status": "Out",
                        "date": "2026-12-07T16:08Z",
                        "shortComment": "Re-evaluated in 7 to 10 days.",
                        "details": {
                            "type": "Shoulder",
                            "detail": "Sprain",
                            "side": "Left",
                            "returnDate": "2026-12-17",
                        },
                        "athlete": {
                            "id": None,
                            "displayName": "Lu Dort",
                            "links": [{"href": "https://www.espn.com/nba/player/_/id/4397020/x"}],
                            "team": {"abbreviation": "OKC"},
                        },
                    }
                ],
            }
        ]
    }
    assert parse_injuries(report) == {
        "4397020": {
            "name": "Lu Dort",
            "team": "OKC",
            "status": "Out",
            "injury": "Left shoulder (sprain)",
            "returnDate": "2026-12-17",
            "comment": "Re-evaluated in 7 to 10 days.",
            "updated": "2026-12-07",
        }
    }


def test_injury_text_skips_details_espn_leaves_unspecified():
    assert injury_text({"type": "Calf", "detail": "Not Specified", "side": "Left"}) == "Left calf"
    assert injury_text({"type": "Not Injury Related"}) == "Not injury related"
    assert injury_text({}) is None


def test_name_key_matches_the_app_and_known_nicknames():
    assert name_key("Nikola Jokić") == "nikola jokic"
    assert name_key("Jaren Jackson Jr.") == "jaren jackson"
    assert name_key("A.J. Green") == "aj green"
    assert name_key("Nic Claxton") == name_key("Nicolas Claxton")


def test_fetch_json_reads_the_cache_and_waits_between_requests(tmp_path):
    calls, waits = [], []

    def get(url):
        calls.append(url)
        return {"url": url}

    path = tmp_path / "a.json"
    assert fetch_json("https://x/a", path, get=get, wait=waits.append) == {"url": "https://x/a"}
    assert fetch_json("https://x/a", path, get=get, wait=waits.append) == {"url": "https://x/a"}
    assert calls == ["https://x/a"]
    assert len(waits) == 1
    fetch_json("https://x/a", path, get=get, wait=waits.append, refresh=True)
    assert len(calls) == 2


def test_injury_facts_keeps_facts_and_drops_espns_writing():
    season = {
        "season": 2026,
        "fetchedAt": "2026-12-08T15:00:00+00:00",
        "injuriesUpdated": "2026-12-08T03:30Z",
        "injuries": {
            "2": {
                "name": "B Player",
                "team": "GSW",
                "status": "Day-To-Day",
                "injury": "Ankle",
                "returnDate": "2026-12-10",
                "comment": "Questionable for Wednesday.",
                "updated": "2026-12-07",
            },
            "1": {
                "name": "A Player",
                "team": "BOS",
                "status": "Out",
                "injury": "Left shoulder (sprain)",
                "returnDate": None,
                "comment": "Out indefinitely.",
                "updated": "2026-12-06",
            },
            "3": {
                "name": "No Team",
                "team": None,
                "status": "Out",
                "injury": None,
                "returnDate": None,
                "comment": None,
                "updated": None,
            },
        },
    }
    facts = injury_facts(season)
    assert facts["asOf"] == "2026-12-07"  # 10:30 p.m. Eastern
    assert [p["name"] for p in facts["players"]] == ["A Player", "B Player"]
    assert facts["players"][1] == {
        "espnId": "2",
        "name": "B Player",
        "team": "GSW",
        "status": "Day-To-Day",
        "injury": "Ankle",
        "returnDate": "2026-12-10",
        "updated": "2026-12-07",
    }
    assert all("comment" not in p for p in facts["players"])


def test_played_numbers_say_which_of_his_teams_games_each_player_played():
    played = [
        ["2026-10-21", "BOS", "NYK", 110, 100],
        ["2026-10-23", "MIA", "BOS", 99, 101],
        ["2026-10-25", "BOS", "MIA", 120, 90],
    ]
    rows = [
        {
            "date": "2026-10-21",
            "team": "BOS",
            "espn_id": "1",
            "name": "A",
            "is_dnp": False,
            "game_type": "regular",
        },
        {
            "date": "2026-10-23",
            "team": "BOS",
            "espn_id": "1",
            "name": "A",
            "is_dnp": True,
            "game_type": "regular",
        },
        {
            "date": "2026-10-25",
            "team": "BOS",
            "espn_id": "1",
            "name": "A",
            "is_dnp": False,
            "game_type": "regular",
        },
        {
            "date": "2026-10-23",
            "team": "MIA",
            "espn_id": "2",
            "name": "B",
            "is_dnp": False,
            "game_type": "regular",
        },
        {
            "date": "2026-10-28",
            "team": "MIA",
            "espn_id": "2",
            "name": "B",
            "is_dnp": False,
            "game_type": "playoff",
        },
    ]
    out = played_numbers(played, rows)
    assert out["games"] == {"BOS": 3, "MIA": 2, "NYK": 1}
    assert out["played"] == {"BOS": {"1": "1,3"}, "MIA": {"2": "1"}}
    assert out["names"] == {"1": "A", "2": "B"}
