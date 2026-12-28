"""Rules for what counts as a decision. Every play here is made up, in the scorers' wording."""

import polars as pl
import pytest

from nfl import build
from nfl.decisions import RAW_COLUMNS, classify, corrections, second_half_receiver, to_table

TEXT = {
    "game_id", "season_type", "home_team", "away_team", "posteam", "defteam", "home_coach",
    "away_coach", "roof", "location", "desc", "field_goal_result", "extra_point_result",
    "two_point_conv_result", "td_team", "punter_player_id", "kicker_player_id",
    "passer_player_id", "rusher_player_id", "fumbled_1_player_id",
}  # fmt: skip
SCHEMA = {c: pl.String if c in TEXT else pl.Float64 for c in RAW_COLUMNS}
STATE = {
    "game_id": "2020_01_AAA_BBB", "season": 2020, "season_type": "REG", "week": 1,
    "home_team": "BBB", "away_team": "AAA", "posteam": "AAA", "defteam": "BBB",
    "home_coach": "Home Coach", "away_coach": "Away Coach", "home_score": 0, "away_score": 0,
    "total_home_score": 0, "total_away_score": 0, "posteam_score": 0, "defteam_score": 0,
    "posteam_score_post": 0, "defteam_score_post": 0, "posteam_timeouts_remaining": 3,
    "defteam_timeouts_remaining": 2, "spread_line": 3.5, "total_line": 44, "roof": "dome",
    "location": "Home", "qtr": 1, "down": 4, "ydstogo": 2, "yardline_100": 45,
    "half_seconds_remaining": 900, "game_seconds_remaining": 2700,
}  # fmt: skip
RUN = {"rush_attempt": 1, "fourth_down_failed": 1}
CONVERTED = {"rush_attempt": 1, "fourth_down_converted": 1}
PASS = {"pass_attempt": 1, "fourth_down_failed": 1}
PUNT = {"punt_attempt": 1}
TRY = {"down": None, "ydstogo": 0}


def frame(*plays):
    rows = [{**STATE, "play_id": i, **p} for i, p in enumerate(plays)]
    return pl.DataFrame(rows, schema=SCHEMA)


def one(desc, **fields):
    # Five punts and kicks make P1 and K1 specialists, on third down so they add no rows.
    team = [{"down": 3, "punt_attempt": 1, "punter_player_id": "P1", "desc": ""}] * 5
    rows = classify(frame(*team, {"desc": desc, **fields}))
    assert rows.height == 1
    return rows.row(0, named=True)


def verdict(desc, **fields):
    row = one(desc, **fields)
    if row["status"] != "decision":
        return row["status"]
    return row["choice"], row["execution"], row["outcome"]


@pytest.mark.parametrize(
    ("desc", "fields", "expected"),
    [
        ("1-A up the middle for 1 yard.", RUN, ("go", "normal", "turnover_on_downs")),
        ("1-A up the middle for 3 yards.", CONVERTED, ("go", "normal", "first_down")),
        ("1-A left end, TOUCHDOWN.", CONVERTED | {"td_team": "AAA"}, ("go", "normal", "touchdown")),
        ("1-A pass INTERCEPTED.", PASS | {"interception": 1}, ("go", "normal", "interception")),
        ("2-P punts 40 yards.", PUNT, ("punt", "normal", "punted")),
        ("2-P punt is BLOCKED.", PUNT | {"punt_blocked": 1}, ("punt", "normal", "blocked")),
        (
            "3-K 40 yard field goal is No Good.",
            {"field_goal_attempt": 1, "field_goal_result": "missed"},
            ("field_goal", "normal", "missed"),
        ),
    ],
)
def test_ordinary_plays(desc, fields, expected):
    assert verdict(desc, **fields) == expected


def test_a_fake_is_a_go():
    fake = ("go", "fake", "first_down")
    assert verdict("(Punt formation) 1-A right end for 9 yards.", **CONVERTED) == fake
    # No formation noted, but the punter ran it.
    assert verdict("2-P right end for 9 yards.", **CONVERTED, rusher_player_id="P1") == fake


def test_a_quarterback_with_no_kicks_is_not_a_specialist():
    assert verdict("1-A right end.", **CONVERTED, rusher_player_id="Q1")[1] == "normal"


def test_a_botched_snap_on_a_kick_is_still_a_kick():
    aborted = RUN | {"aborted_play": 1}
    botched = "2-P FUMBLES (Aborted) at AAA 30, and recovers."
    assert verdict(f"(Punt formation) {botched}", **aborted) == ("punt", "botched_snap", "no_kick")
    assert verdict(f"(Field Goal formation) {botched}", **aborted, yardline_100=20) == (
        "field_goal", "botched_snap", "no_kick",
    )  # fmt: skip
    # No formation noted: the punter handled it, so field position says which kick it was.
    by_punter = aborted | {"fumbled_1_player_id": "P1"}
    assert verdict(botched, **by_punter, yardline_100=70)[0] == "punt"
    assert verdict(botched, **by_punter, yardline_100=20)[0] == "field_goal"


def test_a_botched_snap_on_an_ordinary_play_is_a_go():
    got = verdict("(Shotgun) 1-A FUMBLES (Aborted) at BBB 45.", **RUN, aborted_play=1)
    assert got == ("go", "botched_snap", "turnover_on_downs")


@pytest.mark.parametrize(
    "desc",
    [
        "PENALTY on AAA-6-A, False Start, 5 yards, enforced at BBB 45 - No Play.",
        "(Punt formation) PENALTY on AAA, Delay of Game, 5 yards - No Play.",
        "(Punt formation) Penalty on AAA, Delay of Game, declined.",
    ],
)
def test_penalties_before_the_snap_are_not_decisions(desc):
    assert verdict(desc) == "pre_snap"


def test_defense_jumping_gives_a_first_down_but_no_decision():
    desc = "PENALTY on BBB-9-B, Encroachment, 5 yards, enforced at BBB 45 - No Play."
    assert verdict(desc, first_down_penalty=1) == "pre_snap"


def test_a_replayed_down_is_not_counted():
    desc = "1-A pass short left to 2-B for 9 yards. PENALTY on AAA, Offensive Holding - No Play."
    assert verdict(desc) == "replayed"
    # Enforced from the end of the run, so the run stands in the stats but the down repeats.
    assert verdict("1-A left end for 9 yards. PENALTY on AAA.", rush_attempt=1) == "replayed"


def test_a_defensive_penalty_that_gives_a_first_down_keeps_the_choice():
    go = "1-A pass incomplete to 2-B. PENALTY on BBB, Defensive Pass Interference - No Play."
    punt = "2-P punts 40 yards. PENALTY on BBB, Roughing the Kicker - No Play."
    assert verdict(go, first_down_penalty=1) == ("go", "normal", "first_down_penalty")
    assert verdict(punt, first_down_penalty=1) == ("punt", "normal", "first_down_penalty")
    assert one(go, first_down_penalty=1)["success"] is True


def test_kneels_and_deliberate_safeties_are_not_decisions():
    assert verdict("1-A kneels to BBB 46.", **RUN, qb_kneel=1) == "kneel"
    ran_out = "(Punt formation) 2-P ran ob in End Zone for -9 yards, SAFETY."
    assert verdict(ran_out, **RUN, safety=1) == "gave_safety"
    # A quarterback sacked in the end zone was trying to convert.
    sacked = "1-A sacked in End Zone, SAFETY."
    assert verdict(sacked, **PASS, safety=1) == ("go", "normal", "safety")


# --- tries ---

TWO = TRY | {"two_point_attempt": 1, "two_point_conv_result": "failure", "yardline_100": 2}


def test_tries():
    kick = TRY | {"extra_point_attempt": 1, "yardline_100": 15}
    made = verdict("3-K extra point is GOOD.", **kick, extra_point_result="good")
    assert made == ("extra_point", "normal", "made")
    assert verdict("1-A pass is incomplete.", **TWO) == ("two_point", "normal", "failure")
    assert verdict("1-A rushes kneels.", **TWO) == "kneel"


def test_a_two_point_try_from_the_extra_point_spot_was_a_kick_gone_wrong():
    desc = "(Kick formation) TWO-POINT CONVERSION ATTEMPT. 2-P rushes left end. ATTEMPT FAILS."
    lost_kick = ("extra_point", "botched_snap", "no_kick")
    assert verdict(desc, **TWO | {"yardline_100": 15}) == lost_kick
    # Before 2015 both tries started at the 2, so only the text can tell.
    assert verdict(desc, **TWO, season=2010) == ("two_point", "fake", "failure")
    assert verdict(desc + " Bad snap.", **TWO, season=2010) == lost_kick


def test_a_two_point_try_backed_up_by_a_penalty_is_still_a_two():
    assert verdict("1-A pass is incomplete.", **TWO | {"yardline_100": 12})[0] == "two_point"


# --- the table ---


def table(*plays):
    plays = frame(*plays)
    return to_table(classify(plays), second_half_receiver(plays))


def test_state_is_from_the_deciding_teams_side():
    row = table({"desc": "1-A up the middle.", **RUN}).row(0, named=True)
    assert (row["coach"], row["opponent_coach"], row["is_home"]) == (
        "Away Coach", "Home Coach", False,
    )  # fmt: skip
    # nflverse: spread_line 3.5 means the home team is favored by 3.5.
    assert row["favored_by"] == -3.5
    assert (row["team_timeouts"], row["opponent_timeouts"]) == (3, 2)


def test_no_play_text_or_model_columns():
    columns = set(table({"desc": "1-A up the middle.", **RUN}).columns)
    assert not columns & {"desc", "wp", "vegas_wp", "ep", "epa", "wpa"}


def test_second_half_receiver_comes_from_the_opening_kickoff_not_the_flag():
    # AAA receives the opening kickoff, so BBB gets the second half. The flag says otherwise.
    kickoff = {"down": None, "kickoff_attempt": 1, "home_opening_kickoff": 1, "desc": ""}
    go = {"desc": "1-A up the middle.", **RUN}
    t = table(kickoff, go, go | {"posteam": "BBB", "defteam": "AAA"}, go | {"qtr": 3})
    assert t["receives_second_half"].to_list() == [False, True, None]


def test_impossible_values_are_repaired_and_counted():
    plays = frame(
        {"desc": "1-A up the middle.", **RUN, "yardline_100": 1, "ydstogo": 6},
        {"desc": "1-A up the middle.", **RUN, "posteam_timeouts_remaining": -1},
        {"desc": "3-K extra point is GOOD.", **TRY, "season": 1999, "yardline_100": 70,
         "extra_point_attempt": 1, "extra_point_result": "good"},
    )  # fmt: skip
    rows = classify(plays)
    t = to_table(rows, second_half_receiver(plays))
    assert t["yards_to_go"].to_list() == [1, 2, None]
    assert t["team_timeouts"].to_list() == [3, 0, 3]
    assert t["yards_to_goal"].to_list() == [1, 45, 2]
    assert corrections(rows) == {
        "timeouts_below_zero": 1, "distance_past_goal_line": 1, "try_spot_past_midfield": 1,
    }  # fmt: skip


@pytest.mark.parametrize(
    ("season", "kind", "expected"),
    [
        (2009, "POST", ("any_score", 15, 2, 1999)),
        (2010, "POST", ("fg_answer", 15, 2, 1999)),
        (2011, "REG", ("any_score", 15, 2, 2011)),
        (2012, "REG", ("fg_answer", 15, 2, 2011)),
        (2017, "REG", ("fg_answer", 10, 15, 2016)),
        (2022, "POST", ("both_possess", 15, 15, 2016)),
        (2024, "REG", ("fg_answer", 10, 15, 2024)),
        (2026, "REG", ("both_possess", 10, 15, 2026)),
    ],
)
def test_season_rules(season, kind, expected):
    # docs/nfl/methodology.md: overtime table (section 3) and rule changes.
    play = {"desc": "1-A up the middle.", **RUN, "season": season, "season_type": kind}
    row = table(play).row(0, named=True)
    names = ("overtime_rule", "overtime_minutes", "extra_point_line", "kickoff_era")
    assert tuple(row[n] for n in names) == expected


# --- score check ---


def games(home, away):
    row = {"game_id": STATE["game_id"], "season": 2020, "home_score": home, "away_score": away}
    return pl.DataFrame([row])


def test_a_game_that_misses_its_final_score_is_dropped_and_listed():
    go = {"desc": "1-A up the middle.", **RUN}
    plays = frame(go, go | {"total_away_score": 6})
    good, notes = build.build(plays, games(0, 6))
    assert (good.height, notes["games_dropped_score_check"]) == (2, [])
    bad, notes = build.build(plays, games(0, 7))
    assert (bad.height, notes["games_dropped_score_check"]) == (0, [STATE["game_id"]])


def test_a_running_score_that_falls_fails_the_check():
    go = {"desc": "", **RUN}
    plays = frame(go | {"total_away_score": 7}, go | {"total_away_score": 0}, go)
    assert build.score_failures(plays, games(0, 0)) == [STATE["game_id"]]
