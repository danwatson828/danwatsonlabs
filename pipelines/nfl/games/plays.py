"""Every play since 1999 as the app shows it: the state before it, and what happened in our own
codes. Nothing here is the source's play text, and most of its columns are never read."""

import polars as pl

from nfl.coaches.states import LAST_SEASON, folds, one_person, possessions
from nfl.download import RAW
from nfl.wp import data as wp

EXTRA = (
    "week", "home_coach", "away_coach", "roof", "play_type", "yards_gained", "punt_attempt",
    "field_goal_attempt", "rush_attempt", "pass_attempt", "qb_kneel", "qb_spike", "qb_scramble",
    "sack", "complete_pass", "interception", "fumble_lost", "penalty", "field_goal_result",
    "first_down", "own_kickoff_recovery", "pass", "rush", "incomplete_pass",
)  # fmt: skip
# What a play was, by its place here. The app has the words.
KINDS = [
    "run", "scramble", "complete", "incomplete", "sack", "interception", "spike", "kneel",
    "punt", "field_goal", "extra_point", "two_point", "kickoff", "penalty", "other",
]  # fmt: skip
# And what came of it, as bits.
FLAGS = ["first_down", "touchdown", "their_touchdown", "fumble_lost", "safety", "good", "penalty",
         "recovered", "touchback"]  # fmt: skip


def load() -> pl.DataFrame:
    return wp.load_plays(RAW, EXTRA)


def _is(name: str) -> pl.Expr:
    return pl.col(name).fill_null(0) == 1


def kind() -> pl.Expr:
    ways = [
        (pl.col("event") == "kickoff", "kickoff"),
        (_is("extra_point_attempt"), "extra_point"),
        (_is("two_point_attempt"), "two_point"),
        (pl.col("play_type") == "no_play", "penalty"),
        (_is("punt_attempt"), "punt"),
        (_is("field_goal_attempt"), "field_goal"),
        (_is("qb_kneel"), "kneel"),
        (_is("qb_spike"), "spike"),
        (_is("sack"), "sack"),
        (_is("interception"), "interception"),
        (_is("qb_scramble"), "scramble"),
        (_is("complete_pass"), "complete"),
        (_is("pass_attempt"), "incomplete"),
        (_is("rush_attempt"), "run"),
    ]
    return pl.coalesce(
        *(pl.when(test).then(KINDS.index(name)) for test, name in ways),
        pl.lit(KINDS.index("other")),
    )


def flags() -> pl.Expr:
    own = pl.col("td_team") == pl.col("posteam")
    good = (
        (pl.col("field_goal_result") == "made").fill_null(False)
        | (pl.col("extra_point_result") == "good").fill_null(False)
        | (pl.col("two_point_conv_result") == "success").fill_null(False)
    )
    each = [
        _is("first_down"), own, pl.col("td_team") == pl.col("defteam"), _is("fumble_lost"),
        _is("safety"), good, _is("penalty"), _is("own_kickoff_recovery"), _is("touchback"),
    ]  # fmt: skip
    return pl.sum_horizontal(e.fill_null(False).cast(pl.Int64) * 2**i for i, e in enumerate(each))


def table(plays: pl.DataFrame) -> pl.DataFrame:
    """One row per play, in order. Timeouts and stoppages with no play are dropped."""
    wp.check_unsealed(plays)
    plays = plays.filter(pl.col("season") <= LAST_SEASON)
    stopped = (pl.col("play_type") == "no_play") & ~_is("penalty")
    events = wp._events(plays.filter(~stopped.fill_null(False)))
    return (
        events.join(possessions(events), on=["game_id", "play_id"], how="left",
                    maintain_order="left")
        .join(folds(events), on="game_id", how="left", maintain_order="left")
        .select(
            "game_id", "play_id", "season", "week", "season_type", "fold", "event", "possession",
            "home_team", "away_team", "spread_line", "total_line",
            "posteam_score", "defteam_score", "favored_by", "score_diff", "home", "timeouts",
            "opponent_timeouts", "receives_second_half", "won", "roof",
            home_coach=one_person("home_coach", "home_team"),
            away_coach=one_person("away_coach", "away_team"),
            final_home="home_score",
            final_away="away_score",
            home_gets_second_half=(
                pl.col("second_half_receiver") == pl.col("home_team")
            ).fill_null(False),
            playoff=pl.col("playoff").cast(pl.Int8),
            neutral=pl.col("location") == "Neutral",
            has_ball=pl.col("posteam") == pl.col("home_team"),
            quarter=pl.col("qtr").cast(pl.Int8),
            seconds_left="half_seconds",
            down=pl.when(pl.col("event") == "snap").then("down").cast(pl.Int8),
            yards_to_go=pl.min_horizontal("ydstogo", "yards_to_goal"),
            yards_to_goal="yards_to_goal",
            free_kick=pl.col("last_safety").fill_null(0) == 1,
            kind=kind(),
            flags=flags(),
            yards=pl.col("yards_gained").fill_null(0).cast(pl.Int16),
        )
        .drop_nulls(["score_diff", "yards_to_goal"])
    )  # fmt: skip
