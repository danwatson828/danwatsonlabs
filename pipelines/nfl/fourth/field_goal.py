"""Field goals: the chance of a make, and where a miss leaves the ball.

A longer kick never has a better chance. Past about 50 yards the curve keeps falling at a rate of
its own instead of following the few teams that try. How it was chosen: nfl.fourth.search.
"""

from dataclasses import dataclass

import numpy as np
import polars as pl

from nfl.fourth.data import KICK_YARDS, play_lengths, typical_seconds
from nfl.wp.data import row_weights
from nfl.wp.first_down import Additive, Curve, Line

State = dict[str, np.ndarray]
RIDGE = 1e-6
LONGEST = 70  # yards. No longer kick has been made, so none is offered
# A few dozen kicks from 60 and beyond can't steady the far end of the curve, so it is also told
# that kicks from 75 miss: this many of them, in the latest season.
BEYOND, BEYOND_KICKS = 75, 20
KICK_SPOT = 8  # yards behind the line of scrimmage
HALF_LIFE = 8  # seasons: a kick this old counts half as much

DISTANCE = Curve(-38, -34, -28, -22, -16, -10, -1)
FAR = 32  # yards to goal: a 50-yard kick


def inputs(frame: pl.DataFrame) -> State:
    return {
        "yards_to_goal": frame["yards_to_goal"].cast(pl.Float64).to_numpy(),
        "season": frame["season"].cast(pl.Float64).to_numpy(),
        "roof": frame["roof"].to_numpy(),
    }


def make_terms(s: State) -> tuple[list[tuple], list[tuple]]:
    line = s["yards_to_goal"]
    one = np.ones_like(line)
    indoors = np.isin(s["roof"], ("dome", "closed")) * 1.0
    rising = [
        (DISTANCE, -line, [one]),
        (Line(), -line / 10, [one]),
        (Line(), -np.maximum(line - FAR, 0) / 10, [one]),
        (Line(), -((np.maximum(line - FAR, 0) / 10) ** 2), [one]),
    ]
    free = [
        (Line(), one, [one, (s["season"] - 2010) / 10, indoors, (s["roof"] == "open") * 1.0]),
    ]
    return rising, free


def fit_make(
    s: State, made: np.ndarray, w: np.ndarray, terms=make_terms, season: int | None = None
) -> Additive:
    """The make curve, with the imagined misses from too far out added."""
    n = len(made)
    far = {k: np.append(v, v[-1]) for k, v in s.items()}
    far["yards_to_goal"][n], far["season"][n] = BEYOND - KICK_YARDS, season or s["season"].max()
    far["roof"] = np.append(s["roof"], "outdoors")
    return Additive.fit(far, np.append(made, 0.0), np.append(w, BEYOND_KICKS), RIDGE, terms)


@dataclass
class FieldGoal:
    make: Additive
    last_season: int  # later seasons are taken to be like this one
    penalty: float  # share that end in a first down
    penalty_yards: float
    returned: float  # share of misses and blocks brought back for a touchdown
    seconds: float
    spread: list[list[float]]  # the same as a spread: seconds and how often

    @classmethod
    def fit(
        cls, kicks: pl.DataFrame, draws: dict[str, int] | None = None, around: int | None = None
    ) -> "FieldGoal":
        """`around` is the season to describe, the latest one if left out. Grading a past season
        weighs the seasons on both sides of it."""
        around = int(kicks["season"].max()) if around is None else around
        kicks = kicks.with_columns(w=pl.Series(row_weights(kicks, draws))).filter(pl.col("w") > 0)
        flagged = pl.col("outcome") == "first_down_penalty"
        tried, penalties = kicks.filter(~flagged), kicks.filter(flagged)
        w = tried["w"].to_numpy()
        made = (tried["outcome"] == "made").cast(pl.Float64).to_numpy()
        returned = (tried["touchdown"] == "opponent").fill_null(False).to_numpy()
        fade = 0.5 ** (np.abs(around - tried["season"].to_numpy()) / HALF_LIFE)
        return cls(
            fit_make(make_inputs(tried), made, w * fade, season=around),
            around,
            float(penalties["w"].sum() / kicks["w"].sum()),
            penalty_yards(penalties),
            float(w @ returned / (w @ (1 - made))),
            typical_seconds(tried),
            play_lengths(tried),
        )

    def success(self, s: State) -> np.ndarray:
        """The chance a kick is good, once it isn't wiped out by a penalty."""
        season = np.minimum(s["season"], self.last_season)
        return self.make.predict({**s, "season": season, "score_diff": season})

    def outcomes(self, s: State) -> list[tuple]:
        rows = []
        for i, good in enumerate(self.success(s)):
            line = s["yards_to_goal"][i]
            if line + KICK_YARDS > LONGEST:
                continue
            tried = 1 - self.penalty
            missed = tried * (1 - good)
            back = missed * self.returned
            # At the spot of the kick, or the 20 if that is better for the other team.
            spot = 100 - max(line + KICK_SPOT, 20)
            closer = max(line - self.penalty_yards, 1.0)
            t = self.seconds
            rows += [
                (i, "made", "field_goal", tried * good, np.nan, t),
                (i, "missed", "turnover", missed - back, spot, t),
                (i, "return_touchdown", "return_touchdown", back, np.nan, 2 * t),
                (i, "first_down", "first_down", self.penalty, closer, t),
            ]
        return rows

    def lengths(self, result: str) -> list[list[float]] | None:
        """How long a kick with this result takes, or None if `outcomes` already says."""
        return None if result == "return_touchdown" else self.spread

    def to_dict(self) -> dict:
        d = {k: v for k, v in vars(self).items() if k != "make"}
        return {"make": np.round(self.make.weights, 5).tolist(), **d}

    @classmethod
    def from_dict(cls, d: dict) -> "FieldGoal":
        return cls(**{**d, "make": Additive(np.array(d["make"]), make_terms)})


def make_inputs(frame: pl.DataFrame) -> State:
    s = inputs(frame)
    return s | {"score_diff": s["season"]}  # `Additive` counts its rows


def penalty_yards(rows: pl.DataFrame) -> float:
    """Average yards from a penalty that turned a kick into a first down."""
    r = rows.filter(pl.col("next_spot").is_not_null())
    if not r.height:
        return 5.0
    return float(((r["yards_to_goal"] - r["next_spot"]) * r["w"]).sum() / r["w"].sum())
