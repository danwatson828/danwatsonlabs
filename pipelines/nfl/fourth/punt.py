"""Punts: the full spread of where the other team starts, by line of scrimmage.

Learned from the last few seasons, because punting kept improving. Blocks, returns for touchdowns
and lost muffs are rare, so they borrow from more seasons and a wider stretch of field.
"""

from dataclasses import dataclass

import numpy as np
import polars as pl

from nfl.fourth.data import play_lengths, typical_seconds
from nfl.fourth.field_goal import penalty_yards
from nfl.wp.data import row_weights

SEASONS, RARE_SEASONS = 4, 8
NEARBY, RARE_NEARBY = 3.0, 15.0  # yards: how far evidence carries from one line to another
CLOSEST, FARTHEST = 33, 99  # nobody punts from closer, so closer lines use this one
SHORT_FIELD, LONG_FIELD = 55, 75
SPOT_BIN = 5
TOUCHBACK = 80
RARE = ["blocked", "return_touchdown", "muff_recovered", "touchdown", "safety", "first_down"]


def nearest(seasons: list[int], around: int | None = None) -> list[int]:
    """Seasons by how close they are to `around`, or to the latest. Of two as close, the later."""
    around = max(seasons) if around is None else around
    return sorted(seasons, key=lambda s: (abs(s - around), -s))


def usual(punts: pl.DataFrame) -> pl.DataFrame:
    """Punts that got away and left the other team with the ball."""
    return punts.filter(
        (pl.col("outcome") == "punted")
        & (pl.col("kept") == False)  # noqa: E712
        & pl.col("next_spot").is_not_null()
    )


def nearby(rows: pl.DataFrame, line: int, width: float = NEARBY) -> tuple[np.ndarray, np.ndarray]:
    """Starting spots expected from `line`, and their weights, from punts kicked near it.

    With a long field a yard farther back is a yard of net punting. With a short one the goal line
    decides, so spots carry over as they are."""
    lines, spots = rows["yards_to_goal"].to_numpy(), rows["next_spot"].to_numpy()
    w = rows["w"].to_numpy() * np.exp(-0.5 * ((lines - line) / width) ** 2)
    carry = np.interp(lines, [SHORT_FIELD, LONG_FIELD], [0, 1])
    moved = np.clip(spots + carry * (lines - line), 1, 99)
    return np.where(spots == TOUCHBACK, TOUCHBACK, moved), w


@dataclass
class Punt:
    spots: list[np.ndarray]  # by line of scrimmage: usual starting spots
    chance: list[np.ndarray]
    touchback: np.ndarray
    rare: np.ndarray  # line x kind
    blocked_net: float  # yards from the line of scrimmage, after a block
    penalty_yards: float
    seconds: float
    spread: list[list[float]]  # the same as a spread: seconds and how often
    seasons: tuple[int, int]

    @classmethod
    def fit(
        cls, punts: pl.DataFrame, draws: dict[str, int] | None = None, around: int | None = None
    ) -> "Punt":
        """`around` is the season to describe, the latest one if left out. Grading a past season
        uses the seasons nearest to it."""
        near = nearest(punts["season"].unique().to_list(), around)
        punts = punts.with_columns(w=pl.Series(row_weights(punts, draws))).filter(
            (pl.col("w") > 0) & pl.col("season").is_in(near[:RARE_SEASONS])
        )
        rows = usual(punts.filter(pl.col("season").is_in(near[:SEASONS])))
        spots, chance, touchback = [], [], []
        for line in range(CLOSEST, FARTHEST + 1):
            x, w = nearby(rows, line)
            back = x == TOUCHBACK
            bins = (x[~back] // SPOT_BIN).astype(int)
            n = np.bincount(bins, w[~back], 100 // SPOT_BIN)
            keep = n > 0.002 * n.sum()
            spots.append(np.bincount(bins, (w * x)[~back], 100 // SPOT_BIN)[keep] / n[keep])
            chance.append(n[keep] / n[keep].sum())
            touchback.append(w[back].sum() / w.sum())

        scored = pl.col("touchdown").fill_null("")
        kind = (
            pl.when(scored == "opponent")
            .then(pl.lit("return_touchdown"))
            .when(scored == "own")
            .then(pl.lit("touchdown"))
            .when("safety")
            .then(pl.lit("safety"))
            .when(pl.col("outcome") == "first_down_penalty")
            .then(pl.lit("first_down"))
            .when(pl.col("outcome").is_in(["blocked", "no_kick"]))
            .then(pl.lit("blocked"))
            .when(pl.col("kept").fill_null(False))
            .then(pl.lit("muff_recovered"))
            .otherwise(pl.lit("usual"))
        )
        every = punts.with_columns(kind=kind)
        lines, w, kinds = (every[c].to_numpy() for c in ("yards_to_goal", "w", "kind"))
        at = np.arange(CLOSEST, FARTHEST + 1)[:, None]
        k = w * np.exp(-0.5 * ((lines - at) / RARE_NEARBY) ** 2)
        rare = np.column_stack([k @ (kinds == r) for r in RARE]) / k.sum(1, keepdims=True)

        def average(which: str, value: pl.Expr) -> float:
            r = every.filter((pl.col("kind") == which) & value.is_not_null())
            if not r.height:
                return 0.0
            return float((r.select(value).to_series() * r["w"]).sum() / r["w"].sum())

        line, spot = pl.col("yards_to_goal"), pl.col("next_spot")
        blocked = pl.when(~pl.col("kept")).then(line - (100 - spot))
        return cls(
            spots, chance, np.array(touchback), rare,
            average("blocked", blocked),
            penalty_yards(every.filter(pl.col("kind") == "first_down")),
            typical_seconds(every.filter(pl.col("kind") == "usual")),
            play_lengths(every.filter(pl.col("kind") == "usual")),
            (min(near[:SEASONS]), max(near[:SEASONS])),
        )  # fmt: skip

    def at(self, line: float) -> int:
        return int(np.clip(round(line), CLOSEST, FARTHEST)) - CLOSEST

    def outcomes(self, s: dict[str, np.ndarray]) -> list[tuple]:
        rows, t = [], self.seconds
        for i, line in enumerate(s["yards_to_goal"]):
            at = self.at(line)
            rare = dict(zip(RARE, self.rare[at], strict=True))
            away = 1 - self.rare[at].sum()
            back = away * self.touchback[at]
            # Where the punt came down, going the other way.
            muff = 100 - float(self.spots[at] @ self.chance[at])
            block = float(np.clip(100 - line + self.blocked_net, 1, 99))
            rows += [
                (i, "touchback", "turnover", back, float(TOUCHBACK), t),
                (i, "blocked", "turnover", rare["blocked"], block, t),
                (i, "return_touchdown", "return_touchdown", rare["return_touchdown"], np.nan, t),
                (i, "muff_recovered", "first_down", rare["muff_recovered"], muff, t, 0, 0, True),
                (i, "touchdown", "touchdown", rare["touchdown"], np.nan, t),
                (i, "safety", "safety", rare["safety"], np.nan, t),
                (i, "first_down", "first_down", rare["first_down"],
                 max(line - self.penalty_yards, 1.0), t),
            ]  # fmt: skip
            for spot, chance in zip(self.spots[at], self.chance[at], strict=True):
                rows.append((i, "received", "turnover", (away - back) * chance, spot, t))
        return rows

    def lengths(self, result: str) -> list[list[float]]:
        return self.spread

    def to_dict(self) -> dict:
        numbers = ("blocked_net", "penalty_yards", "seconds")
        return {
            "spots": [np.round(x, 1).tolist() for x in self.spots],
            "chance": [np.round(x, 4).tolist() for x in self.chance],
            "touchback": np.round(self.touchback, 5).tolist(),
            "rare": np.round(self.rare, 6).tolist(),
            **{k: round(getattr(self, k), 3) for k in numbers},
            "spread": self.spread,
            "seasons": list(self.seasons),
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Punt":
        return cls(**{
            **d,
            "spots": [np.array(x) for x in d["spots"]],
            "chance": [np.array(x) / sum(x) for x in d["chance"]],
            "touchback": np.array(d["touchback"]),
            "rare": np.array(d["rare"]),
            "seasons": tuple(d["seasons"]),
        })  # fmt: skip
