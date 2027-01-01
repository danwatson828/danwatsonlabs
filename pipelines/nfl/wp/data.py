"""Tables the win probability models are fitted on, derived from the pinned raw plays in memory.

Nothing here is written to disk. No fit may see 2026 (methodology, section 6). Its file is opened
only when asked for: once by `nfl.season_test`, and after that by the code that shows games in the
app. `check_unsealed` stops any fit that is handed it another way.
"""

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import polars as pl

from nfl.decisions import second_half_receiver
from nfl.eras import era_columns
from nfl.sources import load_sources

SEALED_FROM = 2026  # the first season no fit has seen
# The one-time test of 2026. The app can show that season only once this exists (`nfl.season_test`).
RESULTS = Path(__file__).parents[3] / "docs/evals/nfl-2026-results.json"
SHOWN_THROUGH = SEALED_FROM if RESULTS.exists() else SEALED_FROM - 1
TRAIN_THROUGH = 2021
TUNE = (2022, 2023)
TEST = (2024, 2025)

COLUMNS = [
    "game_id", "play_id", "season", "season_type", "home_team", "away_team", "posteam", "defteam",
    "home_score", "away_score", "posteam_score", "defteam_score", "posteam_timeouts_remaining",
    "defteam_timeouts_remaining", "spread_line", "total_line", "location", "qtr", "down", "ydstogo",
    "yardline_100", "half_seconds_remaining", "desc", "kickoff_attempt", "extra_point_attempt",
    "two_point_attempt", "extra_point_result", "two_point_conv_result", "touchback", "td_team",
    "safety", "fixed_drive", "fixed_drive_result", "posteam_score_post", "defteam_score_post",
]  # fmt: skip
# nflfastR's own win probabilities. Only nfl.wp.evaluate asks for them, to compare against.
BENCHMARKS = ["wp", "vegas_wp"]


class SealedSeason(Exception):
    pass


@dataclass(frozen=True)
class Tables:
    first_downs: pl.DataFrame
    kickoffs: pl.DataFrame
    tries: pl.DataFrame
    games: pl.DataFrame

    def seasons(self, first: int, last: int) -> "Tables":
        keep = pl.col("season").is_between(first, last)
        return Tables(*(t.filter(keep) for t in self.all()))

    def without(self, season: int) -> "Tables":
        return Tables(*(t.filter(pl.col("season") != season) for t in self.all()))

    def all(self) -> tuple[pl.DataFrame, ...]:
        return self.first_downs, self.kickoffs, self.tries, self.games


def check_unsealed(*frames: pl.DataFrame) -> None:
    for frame in frames:
        if frame.height and frame["season"].max() >= SEALED_FROM:
            raise SealedSeason(f"no model may be fitted on season {SEALED_FROM}")


def check_shown(*frames: pl.DataFrame) -> None:
    """For code that shows past games, which may read a season once it has been tested."""
    for frame in frames:
        if frame.height and frame["season"].max() > SHOWN_THROUGH:
            raise SealedSeason(f"season {SEALED_FROM} is sealed until `nfl.season_test` has run")


def load_plays(
    raw: Path, extra: tuple[str, ...] = (), through: int = SEALED_FROM - 1
) -> pl.DataFrame:
    columns = [*COLUMNS, *extra]
    frames = [
        pl.read_parquet(raw / s.filename, columns=columns).select(columns)
        for s in load_sources()
        if s.kind == "pbp" and s.season <= through
    ]
    return pl.concat(frames, how="vertical_relaxed")


def _flag(name: str) -> pl.Expr:
    return pl.col(name).fill_null(0) == 1


def _with_state(plays: pl.DataFrame) -> pl.DataFrame:
    """The state from the side of the team with the ball (on a kickoff, the receiving team)."""
    home = pl.col("posteam") == pl.col("home_team")
    margin = pl.when(home).then(1).otherwise(-1) * (pl.col("home_score") - pl.col("away_score"))
    first_half = pl.col("qtr") <= 2
    return (
        plays.join(second_half_receiver(plays), on="game_id", how="left", maintain_order="left")
        .with_columns(era_columns())
        .with_columns(
            playoff=pl.col("season_type") == "POST",
            first_half=first_half,
            half_seconds=pl.col("half_seconds_remaining").cast(pl.Float64),
            score_diff=(pl.col("posteam_score") - pl.col("defteam_score")).cast(pl.Float64),
            yards_to_goal=pl.col("yardline_100").cast(pl.Float64),
            timeouts=pl.col("posteam_timeouts_remaining").clip(0, 3).cast(pl.Float64),
            opponent_timeouts=pl.col("defteam_timeouts_remaining").clip(0, 3).cast(pl.Float64),
            favored_by=pl.when(home).then("spread_line").otherwise(-pl.col("spread_line")),
            total=pl.col("total_line").cast(pl.Float64),
            # 1 at home, 0 away, 0.5 at a neutral site.
            home=pl.when(pl.col("location") == "Neutral")
            .then(0.5)
            .otherwise(home.cast(pl.Float64)),
            receives_second_half=(
                first_half & (pl.col("second_half_receiver") == pl.col("posteam"))
            ).cast(pl.Float64),
            # A tied game is half a win for each side: the label is 0.5, and it is never dropped.
            won=(margin.sign() + 1) / 2,
            final_margin=margin.cast(pl.Float64),
        )
    )


STATE = [
    "game_id", "play_id", "season", "playoff", "qtr", "posteam", "first_half", "half_seconds",
    "score_diff", "yards_to_goal", "timeouts", "opponent_timeouts", "favored_by", "total", "home",
    "receives_second_half", "overtime_rule", "overtime_minutes", "extra_point_line",
    "kickoff_era", "won", "final_margin",
]  # fmt: skip


def _events(plays: pl.DataFrame) -> pl.DataFrame:
    """Snaps, kickoffs and tries in order, with what came next in the same game."""
    snap = pl.col("down").is_not_null() & pl.col("posteam").is_not_null()
    attempt = _flag("extra_point_attempt") | _flag("two_point_attempt")
    kick = _flag("kickoff_attempt")
    events = _with_state(plays).with_columns(
        event=pl.when(kick)
        .then(pl.lit("kickoff"))
        .when(attempt)
        .then(pl.lit("try"))
        .when(snap)
        .then(pl.lit("snap"))
    )
    after = ["event", "posteam", "yards_to_goal", "half_seconds", "first_half", "qtr"]
    before = ["event", "posteam", "yards_to_goal", "ydstogo", "down", "safety"]
    return (
        events.filter(pl.col("event").is_not_null() & pl.col("posteam").is_not_null())
        .with_columns(pl.col(c).shift(-1).over("game_id").alias(f"next_{c}") for c in after)
        .with_columns(pl.col(c).shift(1).over("game_id").alias(f"last_{c}") for c in before)
    )


def _drive_ends(events: pl.DataFrame) -> pl.DataFrame:
    """For each drive: how it ended, when, and where the next team started."""
    drives = (
        events.group_by("game_id", "fixed_drive", maintain_order=True)
        .agg(
            result=pl.col("fixed_drive_result").drop_nulls().first(),
            team=pl.col("posteam").last(),
            starts=pl.col("half_seconds").first(),
            half=pl.col("first_half").first(),
            quarter=pl.col("qtr").first(),
            spot=pl.col("yards_to_goal").filter(pl.col("event") == "snap").first(),
        )
        .with_columns(
            pl.col(c).shift(-1).over("game_id").alias(f"next_{c}")
            for c in ["team", "starts", "half", "quarter", "spot"]
        )
    )
    same_half = (pl.col("next_half") == pl.col("half")) & (pl.col("next_quarter") <= 4)
    outcome = (
        pl.when(pl.col("result") == "Touchdown")
        .then(pl.lit("touchdown"))
        .when(pl.col("result") == "Field goal")
        .then(pl.lit("field_goal"))
        .when(pl.col("result").is_in(["Opp touchdown", "Safety"]))
        .then(pl.lit("opponent_score"))
        .otherwise(pl.lit("no_score"))
    )
    return drives.select(
        "game_id",
        "fixed_drive",
        drive_outcome=pl.when(pl.col("result").is_not_null()).then(outcome),
        drive_ends=pl.when(same_half).then("next_starts"),
        next_spot=pl.when(same_half & (pl.col("next_team") != pl.col("team"))).then("next_spot"),
    )


def build_tables(
    plays: pl.DataFrame, extra: tuple[str, ...] = (), *, for_test: bool = False
) -> Tables:
    """`for_test` lets in the sealed season, for `nfl.season_test` alone."""
    if not for_test:
        check_unsealed(plays)
    events = _events(plays)
    regulation = pl.col("qtr") <= 4
    # A replayed snap repeats the row before it: same team, spot and distance. Keep the first.
    replay = pl.all_horizontal(
        pl.col(c).eq_missing(pl.col(f"last_{c}"))
        for c in ["event", "posteam", "yards_to_goal", "ydstogo", "down"]
    )
    standard = (pl.col("ydstogo") == 10) | (pl.col("ydstogo") == pl.col("yards_to_goal"))
    first_downs = (
        events.filter(
            regulation & (pl.col("event") == "snap") & (pl.col("down") == 1) & standard & ~replay
        )
        .join(_drive_ends(events), on=["game_id", "fixed_drive"], how="left", maintain_order="left")
        .select(
            *STATE,
            *extra,
            "drive_outcome",
            "next_spot",
            drive_seconds=pl.col("half_seconds") - pl.col("drive_ends"),
            after_kickoff=pl.col("last_event") == "kickoff",
        )
    )
    same_half = (pl.col("next_first_half") == pl.col("first_half")) & (
        (pl.col("next_qtr") <= 4) == (pl.col("qtr") <= 4)
    )
    kept = pl.col("next_posteam") == pl.col("posteam")
    kickoffs = events.filter(pl.col("event") == "kickoff").select(
        *STATE,
        *extra,
        onside=pl.col("desc").fill_null("").str.contains(r"(?i)onside"),
        free_kick=_flag("last_safety"),
        # Re-kicks after a penalty and kicks that ended the half have no result.
        result=pl.when(pl.col("td_team") == pl.col("posteam"))
        .then(pl.lit("return_touchdown"))
        .when(pl.col("td_team") == pl.col("defteam"))
        .then(pl.lit("kicking_touchdown"))
        .when(same_half & (pl.col("next_event") == "snap") & kept)
        .then(pl.lit("received"))
        .when(same_half & (pl.col("next_event") == "snap"))
        .then(pl.lit("recovered")),
        start=pl.when(same_half & (pl.col("next_event") == "snap")).then("next_yards_to_goal"),
        seconds=pl.when(same_half).then(
            (pl.col("half_seconds") - pl.col("next_half_seconds")).clip(0)
        ),
    )
    tries = events.filter(pl.col("event") == "try").select(
        *STATE,
        kick=_flag("extra_point_attempt"),
        good=(pl.col("extra_point_result") == "good").fill_null(False)
        | (pl.col("two_point_conv_result") == "success").fill_null(False),
        score_diff_after=(pl.col("posteam_score_post") - pl.col("defteam_score_post")).cast(
            pl.Float64
        ),
    )
    games = (
        plays.group_by("game_id", maintain_order=True)
        .first()
        .with_columns(era_columns())
        .select(
            "game_id",
            "season",
            "overtime_rule",
            "kickoff_era",
            playoff=pl.col("season_type") == "POST",
            favored_by="spread_line",
            home_won=((pl.col("home_score") - pl.col("away_score")).sign() + 1) / 2,
        )
    )
    overtime = events.filter((pl.col("qtr") >= 5) & (pl.col("event") == "kickoff"))
    receivers = overtime.group_by("game_id", maintain_order=True).agg(
        home_receives=(pl.col("posteam") == pl.col("home_team")).first()
    )
    games = games.join(receivers, on="game_id", how="left", maintain_order="left").join(
        plays.filter(pl.col("qtr") >= 5).select("game_id", overtime=pl.lit(True)).unique(),
        on="game_id", how="left", maintain_order="left",
    ).with_columns(pl.col("overtime").fill_null(False))  # fmt: skip
    needed = ["score_diff", "yards_to_goal", "timeouts", "opponent_timeouts", "favored_by", "won"]
    return Tables(first_downs.drop_nulls(needed), kickoffs, tries, games)


def row_weights(frame: pl.DataFrame, draws: dict[str, int] | None) -> np.ndarray:
    """How many times each row's game was drawn. A game drawn twice counts twice, whole."""
    if draws is None:
        return np.ones(frame.height)
    counts = pl.DataFrame({"game_id": list(draws), "draws": list(draws.values())})
    joined = frame.select("game_id").join(counts, on="game_id", how="left", maintain_order="left")
    return joined["draws"].fill_null(0).cast(pl.Float64).to_numpy()
