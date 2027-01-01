"""Every graded decision, the state it was made in, and the state it led to.

The decisions table says what was chosen. It doesn't say which overtime possession it was, or what
the next state was, so both are read from the plays here and nothing is written out.
"""

import hashlib

import polars as pl

from nfl.wp import data as wp
from nfl.wp.engine import MODEL

FOLDS = 5
FITTED_THROUGH = wp.SEALED_FROM - 1
LAST_SEASON = wp.SHOWN_THROUGH  # the last one in the app
# Two head coaches share a name in the source: the father coached the Colts, the son the Falcons
# and the Seahawks.
SAME_NAME = {("Jim Mora", "IND"): "Jim E. Mora", ("Jim Mora", None): "Jim L. Mora"}
AFTER = [
    "after", "after_mine", "after_quarter", "after_seconds", "after_diff", "after_spot",
    "after_timeouts", "after_opponent_timeouts", "after_possession",
]  # fmt: skip


def _shuffled(game_id: str) -> str:
    return hashlib.sha256(game_id.encode()).hexdigest()


def folds(games: pl.DataFrame) -> pl.DataFrame:
    """Five groups of games. Each season's games are dealt out in a fixed shuffled order, so every
    group has a fifth of every season and its rules."""
    return (
        games.select("game_id", "season")
        .unique()
        .with_columns(order=pl.col("game_id").map_elements(_shuffled, return_dtype=pl.String))
        .sort("season", "order", "game_id")
        .with_columns(fold=(pl.int_range(pl.len()).over("season") % FOLDS).cast(pl.Int8))
        .select("game_id", "fold")
    )


def one_person(coach: str, team: str) -> pl.Expr:
    """The coach's name, told apart where two share one."""
    name = pl.col(coach)
    return (
        pl.when((name == "Jim Mora") & (pl.col(team) == "IND"))
        .then(pl.lit(SAME_NAME["Jim Mora", "IND"]))
        .when(name == "Jim Mora")
        .then(pl.lit(SAME_NAME["Jim Mora", None]))
        .otherwise(name)
    )


def possessions(events: pl.DataFrame) -> pl.DataFrame:
    """Which overtime possession each event belongs to: 1, 2, 3 and so on."""
    extra = events.filter((pl.col("qtr") >= 5) & pl.col("fixed_drive").is_not_null())
    return extra.select(
        "game_id",
        "play_id",
        possession=pl.col("fixed_drive").rank("dense").over("game_id").cast(pl.Int64),
    )


def next_states(plays: pl.DataFrame) -> pl.DataFrame:
    """For every snap, kick and try: what came next, from the side of the team that acts there.

    `after` is `first_down`, `kickoff`, `free_kick`, `touchdown`, `half` (it ended the first half),
    `regulation` (level after four quarters) or `final`. `after_mine` says whether the next state is
    seen from the same team's side as this event."""
    wp.check_shown(plays)
    events = wp._events(plays)
    events = events.join(possessions(events), on=["game_id", "play_id"], how="left")
    events = events.with_columns(
        pl.col(c).shift(-1).over("game_id").alias(f"next_{c}")
        for c in ("score_diff", "timeouts", "opponent_timeouts", "possession")
    )
    end = pl.col("next_event").is_null()
    halftime = pl.col("first_half") & ~pl.col("next_first_half")
    overtime = (pl.col("qtr") <= 4) & (pl.col("next_qtr") >= 5)
    mine = pl.col("next_posteam") == pl.col("posteam")
    after = (
        pl.when(end)
        .then(pl.lit("final"))
        .when(halftime)
        .then(pl.lit("half"))
        .when(overtime)
        .then(pl.lit("regulation"))
        .when(pl.col("next_event") == "try")
        .then(pl.lit("touchdown"))
        .when((pl.col("next_event") == "kickoff") & (pl.col("safety").fill_null(0) == 1))
        .then(pl.lit("free_kick"))
        .when(pl.col("next_event") == "kickoff")
        .then(pl.lit("kickoff"))
        .otherwise(pl.lit("first_down"))
    )
    # A half that ended is seen from this event's own side, at the score the event left.
    left = (pl.col("posteam_score_post") - pl.col("defteam_score_post")).cast(pl.Float64)
    ended = end | halftime | overtime
    return events.with_columns(
        after=after,
        after_mine=ended | mine,
        after_quarter=pl.when(ended).then("qtr").otherwise("next_qtr").cast(pl.Int64),
        after_seconds=pl.when(ended).then(0.0).otherwise("next_half_seconds"),
        after_diff=pl.when(ended).then(left).otherwise("next_score_diff"),
        after_spot=pl.when(after == "first_down").then("next_yards_to_goal"),
        after_timeouts=pl.when(ended).then(pl.lit(3.0)).otherwise("next_timeouts"),
        after_opponent_timeouts=pl.when(ended)
        .then(pl.lit(3.0))
        .otherwise("next_opponent_timeouts"),
        after_possession="next_possession",
    )


def decisions(plays: pl.DataFrame, through: int = LAST_SEASON) -> pl.DataFrame:
    """The decisions table through a season, with folds and next states."""
    table = pl.read_parquet(MODEL.parent / "decisions.parquet").filter(pl.col("season") <= through)
    extra = next_states(plays).select("game_id", "play_id", "possession", "won", *AFTER)
    return (
        table.with_columns(
            coach=one_person("coach", "team"),
            opponent_coach=one_person("opponent_coach", "opponent"),
        )
        .join(folds(table), on="game_id", how="left", maintain_order="left")
        .join(
            extra.with_columns(pl.col("play_id").cast(pl.Int32)),
            on=["game_id", "play_id"],
            how="left",
            maintain_order="left",
            validate="1:1",
        )
    )
