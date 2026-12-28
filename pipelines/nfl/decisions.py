"""Turn raw plays into decisions: what the coach chose, in what state, and what happened.

What counts (tested in tests/test_nfl_decisions.py):

- A decision needs a snap. Penalties before the snap and declined delay penalties aren't decisions.
- Kneel-downs aren't decisions, on fourth down or on a try. Nor is running out of the end zone
  for a safety, which gives up two points on purpose.
- A replayed down isn't counted: the snap that finally stood is. If a penalty on the defense gave
  a first down instead, the down ended there, so the original choice counts.
- The choice is what the team lined up to do. A fake is a go. A botched snap on a kick is still a
  kick. A botched snap on an ordinary play is a go.
- Since 2015 a kick is snapped from the 15 and a two-point try from the 2, so a "two-point try"
  run from kick formation at the 15 was an extra point that went wrong.

The play text is read here to classify plays and is never written out.
"""

import polars as pl

from nfl.eras import era_columns

RAW_COLUMNS = [
    "game_id", "play_id", "season", "season_type", "week", "home_team", "away_team",
    "posteam", "defteam", "home_coach", "away_coach", "home_score", "away_score",
    "total_home_score", "total_away_score", "posteam_score", "defteam_score",
    "posteam_score_post", "defteam_score_post", "posteam_timeouts_remaining",
    "defteam_timeouts_remaining", "spread_line", "total_line", "roof", "location", "qtr", "down",
    "ydstogo", "yardline_100", "goal_to_go", "half_seconds_remaining", "game_seconds_remaining",
    "desc", "yards_gained", "punt_attempt", "field_goal_attempt", "rush_attempt", "pass_attempt",
    "extra_point_attempt", "two_point_attempt", "kickoff_attempt", "qb_kneel", "aborted_play",
    "punt_blocked", "field_goal_result", "extra_point_result", "two_point_conv_result",
    "fourth_down_converted", "fourth_down_failed", "first_down_penalty", "td_team",
    "interception", "fumble_lost", "safety", "home_opening_kickoff", "punter_player_id",
    "kicker_player_id", "passer_player_id", "rusher_player_id", "fumbled_1_player_id",
]  # fmt: skip

DESC = pl.col("desc").fill_null("")
KICK_FORMATION = DESC.str.contains(r"(?i)\((punt|field goal|kick) formation\)")
PUNT_FORMATION = DESC.str.contains(r"(?i)\(punt formation\)")
FAKE_TEXT = DESC.str.contains(r"(?i)\bfake (punt|field goal|fg)\b")
# "Aborted" is the scorers' word; free-text notes catch some they didn't flag.
BOTCHED = (pl.col("aborted_play").fill_null(0) == 1) | DESC.str.contains(
    r"(?i)\baborted\b|\b(bad|high|low|wide) snap"
    r"|\b(fumble|bobble|botch|dropp?|mishandle)(s|d|ed)? (the )?snap"
    r"|snap (was )?(mishandled|fumbled|bobbled)"
)
PUNT_TEXT = DESC.str.contains(r"(?i)\bpunts -?\d|punt is blocked")
FIELD_GOAL_TEXT = DESC.str.contains(r"(?i)field goal is")
PLAY_TEXT = DESC.str.contains(
    r"(?i)\bpass (incomplete|to |short|deep|intended|from)|\bsacked\b|\bscrambles\b|\brushes\b"
    r"|up the middle|\b(left|right) (end|tackle|guard)\b|\bFUMBLES\b"
)
MIN_KICKS = 5  # a season with fewer is a quarterback's surprise punt, not a specialist
FIELD_GOAL_REACH = 40  # past this yard line a botched kick with no formation noted was a punt


def _flag(name: str) -> pl.Expr:
    return pl.col(name).fill_null(0) == 1


def specialists(plays: pl.DataFrame) -> pl.DataFrame:
    """Punters and kickers by season. A pass, run or fumble by one means kick formation.

    Kickoffs don't count: position players cover those when a kicker is hurt.
    """
    places = _flag("field_goal_attempt") | _flag("extra_point_attempt")
    return (
        pl.concat(
            [
                plays.filter(_flag("punt_attempt")).select("season", player="punter_player_id"),
                plays.filter(places).select("season", player="kicker_player_id"),
            ]
        )
        .drop_nulls()
        .group_by("season", "player")
        .len()
        .filter(pl.col("len") >= MIN_KICKS)
        .select("season", "player", specialist=True)
    )


def _with_kick_formation(plays: pl.DataFrame) -> pl.DataFrame:
    known = specialists(plays)
    handlers = ["passer_player_id", "rusher_player_id", "fumbled_1_player_id"]
    for c in handlers:
        plays = plays.join(
            known.rename({"player": c, "specialist": f"{c}_sp"}),
            on=["season", c],
            how="left",
            maintain_order="left",
        )
    by_specialist = pl.any_horizontal(pl.col(f"{c}_sp").fill_null(False) for c in handlers)
    return plays.with_columns(kick_formation=KICK_FORMATION | by_specialist).drop(
        f"{c}_sp" for c in handlers
    )


def _fourth_downs(plays: pl.DataFrame) -> pl.DataFrame:
    """Every fourth-down row, with `status`: decision, replayed, pre_snap, kneel or gave_safety."""
    kick = _flag("punt_attempt") | _flag("field_goal_attempt")
    ran = _flag("rush_attempt") | _flag("pass_attempt")
    stood = kick | ran
    snapped = PUNT_TEXT | FIELD_GOAL_TEXT | PLAY_TEXT
    penalty_first = _flag("first_down_penalty")
    # Holding enforced past the line: the run is on the books, but the down is replayed.
    replayed_run = (
        ran & ~kick & ~_flag("fourth_down_converted") & ~_flag("fourth_down_failed")
    ) & ~penalty_first
    f = plays.filter(pl.col("down") == 4).with_columns(
        status=pl.when(_flag("qb_kneel"))
        .then(pl.lit("kneel"))
        .when(_flag("rush_attempt") & ~kick & ~BOTCHED & _flag("safety"))
        .then(pl.lit("gave_safety"))
        .when(stood & replayed_run)
        .then(pl.lit("replayed"))
        .when(stood)
        .then(pl.lit("decision"))
        .when(snapped & penalty_first)
        .then(pl.lit("decision"))
        .when(snapped)
        .then(pl.lit("replayed"))
        .otherwise(pl.lit("pre_snap")),
        punted=_flag("punt_attempt") | (~stood & PUNT_TEXT),
        kicked=_flag("field_goal_attempt") | (~stood & FIELD_GOAL_TEXT),
        botched=BOTCHED,
    )
    botched_kick = pl.col("kick_formation") & pl.col("botched")
    lined_up_to_punt = PUNT_FORMATION | (
        ~KICK_FORMATION & (pl.col("yardline_100") > FIELD_GOAL_REACH)
    )
    f = f.with_columns(
        choice=pl.when("punted")
        .then(pl.lit("punt"))
        .when("kicked")
        .then(pl.lit("field_goal"))
        .when(botched_kick & lined_up_to_punt)
        .then(pl.lit("punt"))
        .when(botched_kick)
        .then(pl.lit("field_goal"))
        .otherwise(pl.lit("go")),
        execution=pl.when("botched")
        .then(pl.lit("botched_snap"))
        .when((pl.col("kick_formation") | FAKE_TEXT) & ~pl.col("punted") & ~pl.col("kicked"))
        .then(pl.lit("fake"))
        .otherwise(pl.lit("normal")),
    )
    made_line = _flag("fourth_down_converted")
    go = (
        pl.when(made_line & (pl.col("td_team") == pl.col("posteam")))
        .then(pl.lit("touchdown"))
        .when(made_line)
        .then(pl.lit("first_down"))
        .when(penalty_first)
        .then(pl.lit("first_down_penalty"))
        .when(_flag("interception"))
        .then(pl.lit("interception"))
        .when(_flag("fumble_lost"))
        .then(pl.lit("fumble_lost"))
        .when(_flag("safety"))
        .then(pl.lit("safety"))
        .otherwise(pl.lit("turnover_on_downs"))
    )
    no_kick = ~pl.col("punted") & ~pl.col("kicked")
    kick_outcome = (
        pl.when(penalty_first & ~stood)
        .then(pl.lit("first_down_penalty"))
        .when(no_kick)
        .then(pl.lit("no_kick"))
        .when("kicked")
        .then(pl.col("field_goal_result"))
        .when(_flag("punt_blocked"))
        .then(pl.lit("blocked"))
        .otherwise(pl.lit("punted"))
    )
    f = f.with_columns(
        decision_type=pl.lit("fourth_down"),
        outcome=pl.when(pl.col("choice") == "go").then(go).otherwise(kick_outcome),
    )
    return f.with_columns(
        success=pl.when(pl.col("choice") == "go")
        .then(pl.col("outcome").is_in(["touchdown", "first_down", "first_down_penalty"]))
        .when(pl.col("choice") == "field_goal")
        .then(pl.col("outcome") == "made"),
        yards_gained=pl.when((pl.col("choice") == "go") & stood).then("yards_gained"),
    )


def _tries(plays: pl.DataFrame) -> pl.DataFrame:
    kicked = _flag("extra_point_attempt")
    from_kick_spot = (pl.col("season") >= 2015) & (pl.col("yardline_100") >= 10)
    lost_kick = ~kicked & pl.col("kick_formation") & (BOTCHED | from_kick_spot)
    t = plays.filter(kicked | _flag("two_point_attempt")).with_columns(
        status=pl.when(~kicked & DESC.str.contains(r"(?i)\bkneels\b"))
        .then(pl.lit("kneel"))
        .otherwise(pl.lit("decision")),
        decision_type=pl.lit("try"),
        choice=pl.when(kicked | lost_kick)
        .then(pl.lit("extra_point"))
        .otherwise(pl.lit("two_point")),
        execution=pl.when(lost_kick | BOTCHED | (pl.col("extra_point_result") == "aborted"))
        .then(pl.lit("botched_snap"))
        .when(~kicked & pl.col("kick_formation"))
        .then(pl.lit("fake"))
        .otherwise(pl.lit("normal")),
        outcome=pl.when(lost_kick | (pl.col("extra_point_result") == "aborted"))
        .then(pl.lit("no_kick"))
        .when(kicked)
        .then(pl.col("extra_point_result").replace({"good": "made", "failed": "missed"}))
        .otherwise(pl.col("two_point_conv_result")),
        yards_gained=pl.lit(None, pl.Float64),
    )
    return t.with_columns(success=pl.col("outcome").is_in(["made", "success"]))


def second_half_receiver(plays: pl.DataFrame) -> pl.DataFrame:
    """The team due to receive the second-half kickoff: the one that kicked off to start the game.

    Read from the opening kickoff itself. `home_opening_kickoff` is wrong in about 150 games
    (mostly Jacksonville and Oakland at home); the kick agrees with the actual second-half
    kickoff in all of them. On a kickoff row, posteam is the receiving team.
    """
    return (
        plays.filter(_flag("kickoff_attempt") & (pl.col("qtr") == 1))
        .group_by("game_id", maintain_order=True)
        .first()
        .select("game_id", second_half_receiver="defteam")
    )


def classify(plays: pl.DataFrame) -> pl.DataFrame:
    """Fourth-down and try rows with status, choice, execution and outcome, in play order."""
    plays = _with_kick_formation(plays).with_row_index("order")
    return pl.concat([_fourth_downs(plays), _tries(plays)], how="diagonal").sort("order")


def corrections(rows: pl.DataFrame) -> dict[str, int]:
    """How many decision rows `to_table` repairs because the value is impossible."""
    timeouts = pl.min_horizontal("posteam_timeouts_remaining", "defteam_timeouts_remaining")
    return {
        "timeouts_below_zero": rows.filter(timeouts < 0).height,
        "distance_past_goal_line": rows.filter(pl.col("ydstogo") > pl.col("yardline_100")).height,
        "try_spot_past_midfield": rows.filter(
            (pl.col("decision_type") == "try") & (pl.col("yardline_100") > 50)
        ).height,
    }


def to_table(rows: pl.DataFrame, receivers: pl.DataFrame) -> pl.DataFrame:
    """The published table: one row per decision, from the deciding team's side."""
    home = pl.col("posteam") == pl.col("home_team")
    is_try = pl.col("decision_type") == "try"
    first_half = pl.col("qtr") <= 2
    return (
        rows.filter(pl.col("status") == "decision")
        .join(receivers, on="game_id", how="left", maintain_order="left")
        .with_columns(era_columns())
        .select(
            "game_id",
            pl.col("play_id").cast(pl.Int32),
            pl.col("season").cast(pl.Int16),
            "season_type",
            pl.col("week").cast(pl.Int8),
            "decision_type",
            team="posteam",
            opponent="defteam",
            coach=pl.when(home).then("home_coach").otherwise("away_coach"),
            opponent_coach=pl.when(home).then("away_coach").otherwise("home_coach"),
            is_home=home,
            neutral_site=pl.col("location") == "Neutral",
            quarter=pl.col("qtr").cast(pl.Int8),
            half_seconds_left=pl.col("half_seconds_remaining").cast(pl.Int16),
            game_seconds_left=pl.col("game_seconds_remaining").cast(pl.Int16),
            team_score=pl.col("posteam_score").cast(pl.Int16),
            opponent_score=pl.col("defteam_score").cast(pl.Int16),
            team_timeouts=pl.col("posteam_timeouts_remaining").clip(0).cast(pl.Int8),
            opponent_timeouts=pl.col("defteam_timeouts_remaining").clip(0).cast(pl.Int8),
            yards_to_goal=pl.when(is_try & (pl.col("yardline_100") > 50))
            .then("extra_point_line")
            .otherwise("yardline_100")
            .cast(pl.Int8),
            # A try has no line to gain.
            yards_to_go=pl.when(~is_try)
            .then(pl.min_horizontal("ydstogo", "yardline_100"))
            .cast(pl.Int8),
            # Points the team was favored by. nflverse's spread_line is from the home side.
            favored_by=pl.when(home).then("spread_line").otherwise(-pl.col("spread_line")),
            total_line="total_line",
            roof="roof",
            # Only matters before halftime.
            receives_second_half=pl.when(first_half).then(
                pl.col("second_half_receiver") == pl.col("posteam")
            ),
            overtime_rule="overtime_rule",
            overtime_minutes="overtime_minutes",
            extra_point_line="extra_point_line",
            kickoff_era="kickoff_era",
            choice="choice",
            execution="execution",
            outcome="outcome",
            success="success",
            yards_gained=pl.col("yards_gained").cast(pl.Int8),
            points_for=(pl.col("posteam_score_post") - pl.col("posteam_score")).cast(pl.Int8),
            points_against=(pl.col("defteam_score_post") - pl.col("defteam_score")).cast(pl.Int8),
        )
    )
