"""The chance the team with the ball wins, at the start of a regulation first down.

Two candidates, both of which can only rise with score, spread, field position and own timeouts, and
only fall with the opponent's timeouts:

- `Trees`: gradient-boosted trees on top of a score-and-spread baseline.
- `Additive`: a sum of smooth curves, each with weights that can't be negative.
"""

from dataclasses import dataclass, field

import numpy as np
import polars as pl
import xgboost as xgb
from scipy.interpolate import BSpline
from scipy.optimize import minimize
from scipy.special import expit

from nfl.wp.data import check_unsealed, row_weights

INPUTS = [
    "first_half", "half_seconds", "score_diff", "yards_to_goal", "timeouts", "opponent_timeouts",
    "favored_by", "home", "receives_second_half",
]  # fmt: skip
State = dict[str, np.ndarray]


def inputs(frame: pl.DataFrame) -> State:
    return {c: frame[c].cast(pl.Float64).to_numpy() for c in INPUTS}


def share_left(s: State) -> np.ndarray:
    return (s["half_seconds"] + 1800 * s["first_half"]) / 3600


# --- Exact cases ---------------------------------------------------------------------------------

PLAY_CLOCK, KNEELS, FINAL_KNEEL = 40, 3, 3
TWO_MINUTE_WARNING = 120
KNEEL_ROOM = 96  # inside the 4, three kneels could end in a safety


def can_kneel_out(s: State) -> np.ndarray:
    """A lead that kneeling protects: each kneel burns 40 seconds unless the defense stops it.

    Past the two-minute warning only, because the warning is a free timeout.
    """
    burn = (KNEELS - s["opponent_timeouts"]) * PLAY_CLOCK + FINAL_KNEEL
    return (
        (s["first_half"] == 0)
        & (s["score_diff"] > 0)
        & (s["half_seconds"] <= np.minimum(burn, TWO_MINUTE_WARNING))
        & (s["yards_to_goal"] <= KNEEL_ROOM)
    )


# --- Baseline ------------------------------------------------------------------------------------


@dataclass
class Baseline:
    """Score and spread only: the lead, and the points still expected from the spread, over the
    typical swing left in the game, which shrinks with the square root of time."""

    params: np.ndarray  # ball, log lead, log spread, log fade, log floor

    @staticmethod
    def _margin(p: np.ndarray, left: np.ndarray, diff: np.ndarray, spread: np.ndarray):
        swing = np.sqrt(left + np.exp(p[4]))
        return (p[0] + np.exp(p[1]) * diff + np.exp(p[2]) * spread * left ** np.exp(p[3])) / swing

    def margin(self, s: State) -> np.ndarray:
        return self._margin(self.params, share_left(s), s["score_diff"], s["favored_by"])

    @classmethod
    def fit(cls, s: State, y: np.ndarray, w: np.ndarray) -> "Baseline":
        left, diff, spread = share_left(s), s["score_diff"], s["favored_by"]

        def loss(p: np.ndarray) -> float:
            m = cls._margin(p, left, diff, spread)
            return float(np.average(np.logaddexp(0, m) - y * m, weights=w))

        start = np.array([0.1, np.log(0.12), np.log(0.12), 0.0, np.log(0.01)])
        return cls(minimize(loss, start, method="L-BFGS-B").x)


# --- Trees ---------------------------------------------------------------------------------------

TREE_FEATURES = {  # name: direction it may move win probability (0: free)
    "baseline": 1, "score_diff": 1, "spread_now": 1, "yards_to_goal": -1, "timeouts": 1,
    "opponent_timeouts": -1, "game_seconds": 0, "half_seconds": 0, "home": 0,
    "receives_second_half": 0,
}  # fmt: skip


@dataclass(frozen=True)
class TreeSettings:
    rounds: int = 300
    depth: int = 4
    rate: float = 0.03
    leaf: float = 200.0
    ridge: float = 10.0


def tree_matrix(s: State, baseline: np.ndarray) -> np.ndarray:
    left = share_left(s)
    columns = {
        **s,
        "baseline": baseline,
        "spread_now": s["favored_by"] * np.exp(-4 * (1 - left)),
        "game_seconds": left * 3600,
    }
    return np.column_stack([columns[c] for c in TREE_FEATURES]).astype(np.float32)


@dataclass
class Trees:
    baseline: Baseline
    booster: xgb.Booster

    def predict(self, s: State) -> np.ndarray:
        margin = self.baseline.margin(s)
        if not len(margin):
            return margin
        data = xgb.DMatrix(tree_matrix(s, margin), base_margin=margin)
        return self.booster.predict(data).astype(float)

    @classmethod
    def fit(cls, s: State, y: np.ndarray, w: np.ndarray, settings: TreeSettings) -> "Trees":
        baseline = Baseline.fit(s, y, w)
        margin = baseline.margin(s)
        data = xgb.DMatrix(tree_matrix(s, margin), label=y, weight=w, base_margin=margin)
        params = {
            "objective": "binary:logistic",  # takes the 0.5 label of a tied game as it is
            "base_score": 0.5,
            "max_depth": settings.depth,
            "eta": settings.rate,
            "min_child_weight": settings.leaf,
            "lambda": settings.ridge,
            "subsample": 0.7,
            "colsample_bytree": 0.8,
            "monotone_constraints": tuple(TREE_FEATURES.values()),
            "tree_method": "hist",
            "seed": 11,
        }
        return cls(baseline, xgb.train(params, data, num_boost_round=settings.rounds))


# --- Additive challenger -------------------------------------------------------------------------


class Curve:
    """Smooth steps from 0 to 1 across the knots. Any mix with positive weights only rises."""

    def __init__(self, *knots: float):
        self.low, self.high = knots[0], knots[-1]
        self.t = np.r_[[knots[0]] * 3, knots, [knots[-1]] * 3]
        self.size = len(self.t) - 5

    def _spline(self, x: np.ndarray, weights: np.ndarray) -> np.ndarray:
        # Step j is the sum of B-splines from j on, so summing weights gives one ordinary spline.
        c = np.vstack([np.zeros(weights.shape[1]), np.cumsum(weights, axis=0)])
        return BSpline(self.t, c, 3)(np.clip(x, self.low, self.high))

    def columns(self, x: np.ndarray) -> np.ndarray:
        return self._spline(x, np.eye(self.size))

    mixed = _spline


class Steps:
    """Jumps at the leads that change what a score is worth."""

    def __init__(self, *at: float):
        self.at, self.size = np.array(at), len(at)

    def columns(self, x: np.ndarray) -> np.ndarray:
        return (x[:, None] >= self.at).astype(float)

    def mixed(self, x: np.ndarray, weights: np.ndarray) -> np.ndarray:
        c = np.vstack([np.zeros(weights.shape[1]), np.cumsum(weights, axis=0)])
        return c[np.searchsorted(self.at, x, side="right")]


class Line:
    """The value itself."""

    size = 1

    def columns(self, x: np.ndarray) -> np.ndarray:
        return x[:, None]

    def mixed(self, x: np.ndarray, weights: np.ndarray) -> np.ndarray:
        return x[:, None] * weights


LEAD = Curve(-60, -30, -18, -10, -5, 0, 5, 10, 18, 30, 60)
SPREAD = Curve(-15, -7, -3, 0, 3, 7, 15)
FIELD = Curve(-99, -85, -70, -50, -35, -15, -1)
KEY_LEADS = Steps(-16, -11, -8, -7, -3, -2, 0, 1, 2, 4, 7, 9, 12, 17)
SCORE_AWAY = (-8, -3, -2)
CHUNK = 100_000  # rows valued at once, to keep memory flat


def additive_terms(s: State) -> tuple[list[tuple], list[tuple]]:
    """(curve, input, multipliers). Weights on the first list can't be negative, and its curves
    rise and its multipliers are never negative, so a better state can't lower the total."""
    left = share_left(s)
    seconds, one = left * 3600, np.ones_like(left)
    swing = np.sqrt(left + 0.01)
    late, last = np.exp(-seconds / 600), np.exp(-seconds / 120)
    half_late = np.exp(-s["half_seconds"] / 120) * s["first_half"]
    diff, second_half_ball = s["score_diff"], s["receives_second_half"]
    # Late field position matters most when one score ties or wins.
    in_reach = [(diff >= k) * last for k in SCORE_AWAY]
    rising = [
        (LEAD, diff / swing, [one, 1 - left]),
        (SPREAD, s["favored_by"], [left / swing, left**2 / swing]),
        (FIELD, -s["yards_to_goal"], [one, late, last, half_late, *in_reach]),
        (KEY_LEADS, diff, [late, last]),
        (Line(), s["timeouts"], [late, last]),
        (Line(), 3 - s["opponent_timeouts"], [late, last]),
    ]
    free = [
        (Line(), one, [one, left, 1 / swing, late, last, half_late]),
        (Line(), s["home"], [one, left]),
        (Line(), second_half_ball, [one, left - 0.5]),
    ]
    return rising, free


@dataclass
class Additive:
    weights: np.ndarray
    ridge: float = field(default=1e-5)

    def predict(self, s: State) -> np.ndarray:
        n = len(s["score_diff"])
        out = np.zeros(n)
        for i in range(0, n, CHUNK):
            rising, free = additive_terms({k: s[k][i : i + CHUNK] for k in INPUTS})
            total, used = 0.0, 0
            for curve, x, by in rising + free:
                size = curve.size * len(by)
                w = self.weights[used : used + size].reshape(len(by), curve.size).T
                total = total + np.einsum("ij,ji->i", curve.mixed(x, w), np.stack(by))
                used += size
            out[i : i + CHUNK] = expit(total)
        return out

    @staticmethod
    def matrix(s: State) -> tuple[np.ndarray, int]:
        """One column per weight, and how many of them come from the rising terms."""
        rising, free = additive_terms(s)
        blocks = [curve.columns(x) * m[:, None] for curve, x, by in rising + free for m in by]
        count = sum(curve.size * len(by) for curve, _, by in rising)
        return np.column_stack(blocks), count

    @classmethod
    def fit(cls, s: State, y: np.ndarray, w: np.ndarray, ridge: float = 1e-5) -> "Additive":
        x, positive = cls.matrix(s)
        w = w / w.sum()

        def loss(b: np.ndarray) -> tuple[float, np.ndarray]:
            m = x @ b
            value = w @ (np.logaddexp(0, m) - y * m) + ridge * b @ b
            return float(value), x.T @ (w * (expit(m) - y)) + 2 * ridge * b

        bounds = [(0, None)] * positive + [(None, None)] * (x.shape[1] - positive)
        start = np.full(x.shape[1], 0.01)
        options = {"maxiter": 1500, "maxfun": 2000}
        found = minimize(loss, start, jac=True, bounds=bounds, method="L-BFGS-B", options=options)
        return cls(found.x, ridge)


# --- Fitting -------------------------------------------------------------------------------------


def fit_first_down(
    first_downs: pl.DataFrame,
    settings: TreeSettings | float,
    draws: dict[str, int] | None = None,
    half_life: float | None = None,
) -> Trees | Additive:
    """Trees for `TreeSettings`, the additive model for a ridge penalty."""
    check_unsealed(first_downs)
    s = inputs(first_downs)
    w = row_weights(first_downs, draws)
    if half_life:
        season = first_downs["season"].to_numpy()
        w = w * 0.5 ** ((season.max() - season) / half_life)
    keep = (w > 0) & ~can_kneel_out(s)
    s = {k: v[keep] for k, v in s.items()}
    y = first_downs["won"].to_numpy()[keep]
    if isinstance(settings, TreeSettings):
        return Trees.fit(s, y, w[keep], settings)
    return Additive.fit(s, y, w[keep], settings)
