"""What runs and passes on first to third down lead to, as tables the Gamecall app can walk.

A play is judged by the next snap: whose ball, which down, where, and how much clock was gone. So
sacks, scrambles, penalties and returns count for what they did. Scrambles and sacks are passes,
because a pass was called. A down replayed after a penalty is left out.

Teams choose runs and passes to fit the defense in front of them, and the data doesn't show what
they saw. These tables say what each call has led to, not what the other call would have done.
As everywhere, season 2026 is never read (nfl.wp.data).
"""

from pathlib import Path

import numpy as np
import polars as pl

from nfl.fourth.go import pace
from nfl.wp import data as wp

MODEL = Path(__file__).parents[2] / "data/nfl/early-downs.json"
FIRST_SEASON = 2018  # passing rules and habits changed enough that older seasons mislead
PLAYS = ("run", "pass")
DOWNS = (1, 2, 3)
DISTANCES = [1, 2, 4, 6, 8, 10, 14]  # each bucket's longest; one more for longer
ZONES = [5, 10, 20]  # yards to goal, the same way
GAINS = [-7, -3, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 16, 21, 31, 46]  # each later bin's first
KINDS = ("lost", "touchdown", "incomplete", "flag")  # then one per bin of yards gained
WIDTH = len(KINDS) + len(GAINS) + 1
PACES = 8
LIKE = 40  # plays' worth of pull toward the wider group


def load(raw: Path) -> pl.DataFrame:
    """One row per run or pass that led to another snap or a score, in regulation."""
    extra = ("pass", "rush", "qb_kneel", "qb_spike", "incomplete_pass")
    frames = [
        pl.read_parquet(raw / s.filename, columns=[*wp.COLUMNS, *extra])
        for s in wp.load_sources()
        if s.kind == "pbp" and FIRST_SEASON <= s.season < wp.SEALED_FROM
    ]
    return rows(pl.concat(frames, how="vertical_relaxed"))


def rows(plays: pl.DataFrame) -> pl.DataFrame:
    wp.check_unsealed(plays)
    events = wp._events(plays).with_columns(
        pl.col(c).shift(-1).over("game_id").alias(f"next_{c}")
        for c in ("down", "timeouts", "opponent_timeouts")
    )
    own, theirs = pl.col("td_team") == pl.col("posteam"), pl.col("td_team") == pl.col("defteam")
    snap = (pl.col("next_event") == "snap") & (pl.col("next_first_half") == pl.col("first_half"))
    kept = snap & (pl.col("next_posteam") == pl.col("posteam"))
    gain = pl.col("yards_to_goal") - pl.col("next_yards_to_goal")
    to_go = pl.min_horizontal("ydstogo", "yards_to_goal")
    return (
        events.filter(
            (pl.col("event") == "snap")
            & pl.col("down").is_between(1, 3)
            & (pl.col("qtr") <= 4)
            & ((pl.col("pass") == 1) | (pl.col("rush") == 1))
            & (pl.col("qb_kneel").fill_null(0) == 0)
            & (pl.col("qb_spike").fill_null(0) == 0)
        )
        .with_columns(
            to_go=to_go.cast(pl.Float64),
            play=(pl.col("pass") == 1).cast(pl.Int64),
            returned=theirs.fill_null(False),
            kind=pl.when(own)
            .then(pl.lit("touchdown"))
            .when(theirs)
            .then(pl.lit("lost"))
            .when(snap & ~kept)
            .then(pl.lit("lost"))
            .when(kept & (pl.col("next_down") == 1) & (gain < to_go))
            .then(pl.lit("flag"))
            .when(kept & (pl.col("next_down") == 1))
            .then(pl.lit("gain"))
            .when(kept & (pl.col("next_down") == pl.col("down") + 1))
            .then(
                pl.when((pl.col("incomplete_pass") == 1) & (gain == 0))
                .then(pl.lit("incomplete"))
                .otherwise(pl.lit("gain"))
            ),
            # On a lost ball, how far downfield the other team took over.
            gain=pl.when(own)
            .then("yards_to_goal")
            .when(snap & ~kept)
            .then(pl.col("yards_to_goal") - (100 - pl.col("next_yards_to_goal")))
            .when(kept)
            .then(gain),
            seconds=pl.when(
                kept
                & (pl.col("next_timeouts") == pl.col("timeouts"))
                & (pl.col("next_opponent_timeouts") == pl.col("opponent_timeouts"))
            ).then((pl.col("half_seconds") - pl.col("next_half_seconds")).clip(0, 45)),
        )
        .filter(pl.col("kind").is_not_null() & pl.col("score_diff").is_not_null())
        .select(
            "game_id", "season", "down", "to_go", "yards_to_goal", "play", "kind", "gain",
            "returned", "seconds", "qtr", "score_diff", "half_seconds", "timeouts",
        )
    )  # fmt: skip


def fit(table: pl.DataFrame, draws: dict[str, int] | None = None) -> dict:
    w = wp.row_weights(table, draws)
    col = {c: table[c].to_numpy() for c in table.columns}
    kind, gain = col["kind"], np.nan_to_num(col["gain"].astype(float))
    down = col["down"].astype(int) - 1
    distance = np.searchsorted(DISTANCES, col["to_go"])
    zone = np.searchsorted(ZONES, col["yards_to_goal"])
    play = col["play"]
    # Far out, a touchdown is just a long gain. Close in, room runs out, so it's its own result.
    scored = (kind == "touchdown") & (zone < len(ZONES))
    place = np.select(
        [kind == "lost", scored, kind == "incomplete", kind == "flag"],
        range(4),
        len(KINDS) + np.searchsorted(GAINS, gain, side="right"),
    )

    shape = (2, len(DOWNS), len(DISTANCES) + 1, len(ZONES) + 1, WIDTH)
    counts = np.zeros(shape)
    np.add.at(counts, (play, down, distance, zone, place), w)

    def share(c: np.ndarray, wider: np.ndarray) -> np.ndarray:
        return (c + LIKE * wider) / (c.sum(-1, keepdims=True) + LIKE)

    by_zone = counts.sum((1, 2), keepdims=True)
    by_zone = by_zone / by_zone.sum(-1, keepdims=True)
    chance = share(counts, share(counts.sum(1, keepdims=True), by_zone))

    held = ~np.isin(kind, ["lost", "flag", "incomplete"]) & ~scored
    middle = [
        round(float(np.average(gain[held & (place == len(KINDS) + b)],
                               weights=w[held & (place == len(KINDS) + b)])), 1)
        for b in range(len(GAINS) + 1)
    ]  # fmt: skip

    def mean(values: np.ndarray, mask: np.ndarray) -> float:
        return float(np.average(values[mask], weights=w[mask]))

    lost = [(kind == "lost") & (play == p) for p in (0, 1)]
    at = pace(col["qtr"], col["score_diff"], col["half_seconds"], col["timeouts"])
    seconds = col["seconds"].astype(float)
    timed = ~np.isnan(seconds)

    def clock(which: int, call: int, stopped: bool) -> float:
        here = (at == which) & (play == call) & (stopped == (kind == "incomplete"))
        return round(mean(seconds, timed & here), 1)

    calls, passes = (np.zeros((PACES, len(DOWNS), len(DISTANCES) + 1)) for _ in range(2))
    np.add.at(calls, (at, down, distance), w)
    np.add.at(passes, (at, down, distance), w * play)
    usual = passes.sum(0) / calls.sum(0)
    return {
        "chance": np.rint(chance * 1e4).astype(int).tolist(),
        "gain": middle,
        "flag": float(np.median(gain[kind == "flag"])),
        "lost": [round(mean(gain, x & ~col["returned"]), 1) for x in lost],
        "returned": [round(mean(col["returned"].astype(float), x), 4) for x in lost],
        # By pace: a run, a pass that kept the clock going, an incomplete one.
"seconds": [[clock(p, *way) for way in ((0, False), (1, False), (1, True))] for p in range(PACES)],
        "passes": np.round((passes + LIKE * usual) / (calls + LIKE), 3).tolist(),
    }  # fmt: skip
