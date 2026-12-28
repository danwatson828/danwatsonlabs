"""What a kickoff leads to, by rule era: who gets the ball, where, and how much time it took.

A `Spread` is a short list of results with their chances. The engine values a kickoff by averaging
win probability over all of them. `averaged` collapses it to one typical start, the shortcut
nfl4th takes, so the evaluation can test whether the full spread earns its place.
"""

from dataclasses import dataclass

import numpy as np
import polars as pl

from nfl.wp.data import check_unsealed, row_weights

RESULTS = ["received", "recovered", "return_touchdown", "kicking_touchdown"]
RECEIVED, RECOVERED, RETURN_TD, KICKING_TD = range(4)
CLOCK_ROOM = 30  # kicks with less time left often end the half, which hides how long they take
SPOT_BIN = 5
SECOND_BINS = [0, 4, 7]  # none (a touchback), short return, usual return, long return

# When teams kick onside: behind by this much, with this long left in the game.
LEAD_BINS = [3, 8, 16]
TIME_BINS = [30, 60, 120, 180, 300, 600]
ONSIDE_SECONDS = TIME_BINS[-1]
PRIOR_KICKS = 5
ONSIDE_RULES = 2018  # a running start was banned, and recoveries fell


def kickoff_era(season: int) -> int:
    """First season of the kickoff rules used. 2026 stays sealed, so it borrows 2025's."""
    return next(first for first in (2025, 2024, 2016, 2011, 0) if season >= first) or 1999


@dataclass
class Spread:
    result: np.ndarray
    start: np.ndarray  # yards to goal for whoever has the ball
    seconds: np.ndarray
    chance: np.ndarray

    def averaged(self) -> "Spread":
        """One received kick at the average start. Everything else about the kick is lost."""
        got = self.result == RECEIVED
        w = self.chance[got] / self.chance[got].sum()
        start, seconds = w @ self.start[got], w @ self.seconds[got]
        return Spread(np.array([RECEIVED]), np.array([start]), np.array([seconds]), np.ones(1))

    def to_dict(self) -> dict[str, list[float]]:
        return {k: np.round(v, 5).tolist() for k, v in vars(self).items()}

    @classmethod
    def from_dict(cls, d: dict[str, list[float]]) -> "Spread":
        return cls(np.array(d["result"], int), *(np.array(d[k]) for k in list(d)[1:]))


def spread_of(kicks: pl.DataFrame, weights: np.ndarray) -> Spread:
    ball = pl.col("result").is_in(["received", "recovered"])
    rows = (
        kicks.with_columns(w=pl.Series(weights))
        .filter(
            pl.col("result").is_not_null()
            & (pl.col("half_seconds") >= CLOCK_ROOM)
            & (pl.col("w") > 0)
            & (~ball | pl.col("start").is_not_null())
        )
        .with_columns(
            result=pl.col("result").replace_strict(RESULTS, range(4), return_dtype=pl.Int64),
            start=pl.when(ball).then("start").otherwise(0.0),
        )
        .group_by(
            "result",
            (pl.col("start") / SPOT_BIN).round().alias("spot"),
            pl.sum_horizontal(pl.col("seconds") > b for b in SECOND_BINS).alias("pace"),
        )
        .agg(
            start=(pl.col("start") * pl.col("w")).sum() / pl.col("w").sum(),
            seconds=(pl.col("seconds") * pl.col("w")).sum() / pl.col("w").sum(),
            w=pl.col("w").sum(),
        )
        .sort("result", "spot", "pace")
    )
    if not rows.height:
        raise ValueError("no kickoffs to learn from")
    chance = rows["w"].to_numpy()
    return Spread(
        rows["result"].to_numpy(),
        rows["start"].to_numpy(),
        rows["seconds"].to_numpy(),
        chance / chance.sum(),
    )


def _bins(lead: np.ndarray, seconds: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    return np.searchsorted(LEAD_BINS, lead), np.searchsorted(TIME_BINS, seconds)


@dataclass
class Kickoffs:
    normal: dict[int, Spread]  # by era
    onside: dict[int, Spread]  # by the first season of the recovery rules
    free_kick: Spread
    onside_rate: np.ndarray  # receiving team's lead by time left

    def era(self, season: int) -> Spread:
        era = kickoff_era(season)
        if era not in self.normal:
            raise ValueError(f"no kickoffs fitted for the {era} rules")
        return self.normal[era]

    def onside_kick(self, season: int) -> Spread:
        return self.onside[ONSIDE_RULES if season >= ONSIDE_RULES else 1999]

    def onside_chance(
        self, first_half: np.ndarray, receiver_lead: np.ndarray, half_seconds: np.ndarray
    ) -> np.ndarray:
        late = ~first_half.astype(bool) & (receiver_lead > 0) & (half_seconds <= ONSIDE_SECONDS)
        i, j = _bins(receiver_lead, np.minimum(half_seconds, ONSIDE_SECONDS))
        return np.where(late, self.onside_rate[i, j], 0.0)

    @classmethod
    def fit(cls, kicks: pl.DataFrame, draws: dict[str, int] | None = None) -> "Kickoffs":
        check_unsealed(kicks)
        kicks = kicks.with_columns(w=pl.Series(row_weights(kicks, draws)))
        placed = kicks.filter(~pl.col("free_kick"))
        late = (
            (pl.col("qtr") == 4)
            & (pl.col("score_diff") > 0)
            & (pl.col("half_seconds") <= ONSIDE_SECONDS)
        )

        def spread(rows: pl.DataFrame) -> Spread:
            return spread_of(rows.drop("w"), rows["w"].to_numpy())

        # Surprise onside kicks stay in the normal spread, at the rate teams really try them.
        usual = placed.filter(~(late & pl.col("onside")).fill_null(False))
        tried = placed.filter(late & pl.col("onside"))
        chances = placed.filter(late & pl.col("result").is_not_null())
        i, j = _bins(chances["score_diff"].to_numpy(), chances["half_seconds"].to_numpy())
        shape = (len(LEAD_BINS) + 1, len(TIME_BINS))
        kicked, total = np.zeros(shape), np.zeros(shape)
        w = chances["w"].to_numpy()
        np.add.at(total, (i, j), w)
        np.add.at(kicked, (i, j), w * chances["onside"].to_numpy())
        by_time = kicked.sum(0) / np.maximum(total.sum(0), 1)
        recent = pl.col("season") >= ONSIDE_RULES
        onside = {1999: tried.filter(~recent), ONSIDE_RULES: tried.filter(recent)}
        return cls(
            normal={
                era: spread(usual.filter(pl.col("kickoff_era") == era))
                for era in sorted(usual["kickoff_era"].unique())
            },
            onside={first: spread(rows) for first, rows in onside.items() if rows.height},
            free_kick=spread(kicks.filter("free_kick")),
            onside_rate=(kicked + PRIOR_KICKS * by_time) / (total + PRIOR_KICKS),
        )

    def averaged(self) -> "Kickoffs":
        return Kickoffs(
            {k: v.averaged() for k, v in self.normal.items()},
            self.onside, self.free_kick.averaged(), self.onside_rate,
        )  # fmt: skip

    def to_dict(self) -> dict:
        return {
            "normal": {str(k): v.to_dict() for k, v in self.normal.items()},
            "onside": {str(k): v.to_dict() for k, v in self.onside.items()},
            "free_kick": self.free_kick.to_dict(),
            "onside_rate": np.round(self.onside_rate, 5).tolist(),
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Kickoffs":
        return cls(
            {int(k): Spread.from_dict(v) for k, v in d["normal"].items()},
            {int(k): Spread.from_dict(v) for k, v in d["onside"].items()},
            Spread.from_dict(d["free_kick"]),
            np.array(d["onside_rate"]),
        )
