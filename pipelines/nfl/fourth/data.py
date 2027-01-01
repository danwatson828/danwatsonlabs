"""Tables the fourth-down models are fitted on, derived from the pinned raw plays in memory.

Each row is one play with the state before it, what happened, and where the next team started. The
next snap says where a play really ended, after returns and penalties. As with win probability,
the sealed season's file is never opened (nfl.wp.data).
"""

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import polars as pl

from nfl.decisions import RAW_COLUMNS, classify
from nfl.wp import data as wp

EXTRA = (
    *[c for c in RAW_COLUMNS if c not in wp.COLUMNS],
    "qb_spike", "third_down_converted", "third_down_failed", "temp", "wind",
    "weather",
)  # fmt: skip
TOO_WINDY = 40  # miles an hour: the few readings above this are typing mistakes (71, 89)
KICK_YARDS = 18  # ten yards of end zone and an eight-yard snap


def wind_speed(weather: str = "weather") -> pl.Expr:
    """Miles an hour from the game book's weather line, such as "Cloudy Temp: 43° F, Wind: SW 12
    mph". The number before any gust counts, calm is 0, and a blank or impossible one is missing.
    """
    said = pl.col(weather).str.extract(r"(?i).*\bwind:\s*(.*)$")
    speed = said.str.extract(r"(\d+)").cast(pl.Float64)
    speed = pl.when(speed <= TOO_WINDY).then(speed)
    return pl.when(speed.is_null() & said.str.contains("(?i)calm")).then(0.0).otherwise(speed)


@dataclass(frozen=True)
class Tables:
    goes: pl.DataFrame  # third and fourth downs
    field_goals: pl.DataFrame
    punts: pl.DataFrame

    def seasons(self, first: int, last: int) -> "Tables":
        keep = pl.col("season").is_between(first, last)
        return Tables(*(t.filter(keep) for t in self.all()))

    def without(self, season: int) -> "Tables":
        return Tables(*(t.filter(pl.col("season") != season) for t in self.all()))

    def all(self) -> tuple[pl.DataFrame, ...]:
        return self.goes, self.field_goals, self.punts


def load_plays(raw: Path, through: int = wp.SEALED_FROM - 1) -> pl.DataFrame:
    return wp.load_plays(raw, EXTRA, through)


def _attempts(plays: pl.DataFrame) -> pl.DataFrame:
    """Third and fourth downs that stood, put through the same rules as the decisions table."""
    third = plays.filter((pl.col("down") == 3) & (pl.col("qb_spike").fill_null(0) == 0))
    third = third.with_columns(
        down=pl.lit(4.0),
        fourth_down_converted=pl.col("third_down_converted"),
        fourth_down_failed=pl.col("third_down_failed"),
    )
    fourth = plays.filter((pl.col("down") == 4) & (pl.col("qb_spike").fill_null(0) == 0))
    keep = ["game_id", "play_id", "choice", "execution", "outcome", "success"]
    return pl.concat(
        classify(rows.with_columns(pl.col("down").cast(pl.Float64)))
        .filter((pl.col("status") == "decision") & (pl.col("decision_type") == "fourth_down"))
        .select(*keep, fourth=pl.lit(is_fourth))
        for rows, is_fourth in ((third, False), (fourth, True))
    )


def build_tables(plays: pl.DataFrame, *, for_test: bool = False) -> Tables:
    if not for_test:
        wp.check_unsealed(plays)
    events = wp._events(plays).with_columns(
        pl.col(c).shift(-1).over("game_id").alias(f"next_{c}")
        for c in ("timeouts", "opponent_timeouts")
    )
    same_period = (pl.col("next_first_half") == pl.col("first_half")) & (
        (pl.col("next_qtr") <= 4) == (pl.col("qtr") <= 4)
    )
    snap = same_period & (pl.col("next_event") == "snap")
    kept = pl.col("next_posteam") == pl.col("posteam")
    scored = pl.col("td_team").is_not_null()
    rows = (
        events.join(_attempts(plays), on=["game_id", "play_id"], maintain_order="left")
        .with_columns(
            yards_to_go=pl.min_horizontal("ydstogo", "yards_to_goal").cast(pl.Float64),
            fourth=pl.col("fourth").cast(pl.Float64),
            # Whose ball it was next, and how far from the goal, if the half allowed another snap.
            kept=pl.when(snap & ~scored).then(kept),
            next_spot=pl.when(snap & ~scored).then("next_yards_to_goal"),
            seconds=pl.when(same_period).then(
                (pl.col("half_seconds") - pl.col("next_half_seconds")).clip(0)
            ),
            timeouts_used=pl.when(snap & kept).then(
                (pl.col("timeouts") - pl.col("next_timeouts")).clip(0, 1)
            ),
            opponent_timeouts_used=pl.when(snap & kept).then(
                (pl.col("opponent_timeouts") - pl.col("next_opponent_timeouts")).clip(0, 1)
            ),
            touchdown=pl.when(pl.col("td_team") == pl.col("posteam"))
            .then(pl.lit("own"))
            .when(scored)
            .then(pl.lit("opponent")),
            safety=pl.col("safety").fill_null(0) == 1,
            wind_said=wind_speed(),
        )
        .select(
            *wp.STATE, "fourth", "yards_to_go", "choice", "execution", "outcome", "success",
            "yards_gained", "kept", "next_spot", "seconds", "timeouts_used",
            "opponent_timeouts_used", "touchdown", "safety", "roof", "temp", "wind",
            "wind_said", "kicker_player_id",
        )
        .drop_nulls(["score_diff", "yards_to_goal", "yards_to_go", "favored_by", "total"])
    )  # fmt: skip
    fourth = pl.col("fourth") == 1
    return Tables(
        # A fake is a different play from lining up to go, so it teaches the go model nothing.
        goes=rows.filter((pl.col("choice") == "go") & (pl.col("execution") != "fake")),
        field_goals=rows.filter(fourth & (pl.col("choice") == "field_goal")),
        punts=rows.filter(fourth & (pl.col("choice") == "punt")),
    )


def typical_seconds(rows: pl.DataFrame) -> float:
    """The middle time a play took, by weight `w`. A few clocks are misread by minutes, so an
    average would be far too long."""
    timed = rows.filter(pl.col("seconds").is_not_null() & (pl.col("w") > 0)).sort("seconds")
    reached = np.cumsum(timed["w"].to_numpy())
    return float(timed["seconds"][int(np.searchsorted(reached, reached[-1] / 2))])


# Clocks outside these are nearly all misread, or ran on after the play.
BELIEVED = (2, 15)
COMMON = 0.05  # a rarer length is pooled with the next one, which keeps the list short


def play_lengths(rows: pl.DataFrame) -> list[list[float]]:
    """How long a play that stops the clock takes: seconds and how often, shortest first."""
    timed = rows.filter(pl.col("seconds").is_between(*BELIEVED))
    count = np.bincount(timed["seconds"].to_numpy().astype(int), timed["w"].to_numpy())
    share = count / count.sum()
    pools: list[list[int]] = [[]]
    for second in np.flatnonzero(share):
        if share[pools[-1]].sum() >= COMMON:
            pools.append([])
        pools[-1].append(int(second))
    if len(pools) > 1 and share[pools[-1]].sum() < COMMON:
        rare = pools.pop()
        pools[-1] += rare
    return [
        [round(float(share[p] @ p / share[p].sum()), 4), round(float(share[p].sum()), 5)]
        for p in pools
    ]
