"""The chance the team with the ball wins, at the start of a regulation first down.

Two models, averaged:

- `Additive`: a sum of smooth curves, each with weights that can't be negative.
- `Trees`: small gradient-boosted trees on top of a score-and-spread baseline.

Each can only rise with score, spread, field position and own timeouts, and only fall with the
opponent's timeouts, so their average can't break those rules either. How they were chosen:
nfl.wp.search and docs/evals/nfl-win-probability-v0.md.
"""

import base64
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import polars as pl
import xgboost as xgb
from scipy.interpolate import BSpline
from scipy.optimize import minimize
from scipy.special import expit, logit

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


# Measured on fourth quarters of 1999-2023, teams ahead by 1 to 8 with under two minutes left.
SNAP = 5  # seconds a run takes when a timeout follows it
PUNT, PUNT_NET = 9, 40  # seconds and yards
PUNT_TOUCHBACK = 80  # yards to goal from the 20
RUN_OUT_FROM = 180  # with more time than this, running out the clock isn't the plan
SURE = 0.99  # a run can be fumbled away and a punt blocked


def seconds_handed_back(s: State, timeouts_used: np.ndarray) -> np.ndarray:
    """Time left after three runs that go nowhere and a punt. The play clock runs down after each
    run unless the defense spends a timeout or the two-minute warning stops it."""
    left, saved = s["half_seconds"].astype(float), np.array(timeouts_used, float)
    for _ in range(KNEELS):
        before, left = left, left - SNAP
        warning = (before > TWO_MINUTE_WARNING) & (left <= TWO_MINUTE_WARNING)
        stopped = ~warning & (saved > 0)
        ran = left - PLAY_CLOCK
        ran = np.where(left > TWO_MINUTE_WARNING, np.maximum(ran, TWO_MINUTE_WARNING), ran)
        left, saved = np.where(warning | stopped, left, ran), saved - stopped
    return np.maximum(left - PUNT, 0)


def run_out_the_clock(
    predict: Callable[[State], np.ndarray], s: State, first_down: float = 0.0
) -> np.ndarray:
    """What a leader's chance is worth, at least, if it runs three times and then punts.

    The trailing team picks how many timeouts to spend, so having more never hurts it. Zero where
    this doesn't apply. `first_down` is the chance the series wins the game outright instead, past
    the two-minute warning. The shipped rule leaves it at zero: see nfl.wp.search.
    """
    out = np.zeros(len(s["score_diff"]))
    here = (
        (s["first_half"] == 0)
        & (s["score_diff"] > 0)
        & (s["half_seconds"] <= RUN_OUT_FROM)
        & (s["yards_to_goal"] <= KNEEL_ROOM)
    )
    if not here.any():
        return out
    lead = {c: s[c][here] for c in INPUTS}
    best = np.zeros(int(here.sum()))
    for spent in range(4):
        left = seconds_handed_back(lead, np.full(len(best), spent))
        able = (lead["opponent_timeouts"] >= spent) & (left > 0)
        if not able.any():
            continue
        spot = np.minimum(100 - lead["yards_to_goal"] + PUNT_NET, PUNT_TOUCHBACK)
        after = {
            **lead,
            "score_diff": -lead["score_diff"],
            "favored_by": -lead["favored_by"],
            "home": 1 - lead["home"],
            "half_seconds": left,
            "yards_to_goal": spot,
            "timeouts": lead["opponent_timeouts"] - spent,
            "opponent_timeouts": lead["timeouts"],
        }
        chance = predict({k: v[able] for k, v in after.items()})
        best[able] = np.maximum(best[able], chance)
    held = np.where(lead["half_seconds"] <= TWO_MINUTE_WARNING, 1 - first_down, 1)
    out[here] = np.minimum(1 - held * best, SURE)
    return out


def with_clock_rules(predict: Callable[[State], np.ndarray], s: State) -> np.ndarray:
    """A fitted model's answer, corrected where the clock settles more than it could learn.

    The fit leaves out leads that kneeling protects and has few close games in the last minute, so
    on its own it doesn't see that a leader with the ball uses up the time.
    """
    held = np.maximum(predict(s), run_out_the_clock(predict, s))
    return np.where(can_kneel_out(s), 1.0, held)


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
    early: int = 100  # trees used before the fourth quarter, when results say less
    depth: int = 4
    rate: float = 0.03
    leaf: float = 50.0
    ridge: float = 10.0


ALL_TREES, FEW_TREES = 210, 900  # seconds left in the game; blended in between
# Trees move in steps, so late in a close game one second could move the answer 4 points. In the
# fourth quarter they're averaged over nearby clocks, about 20% either side. The clocks sit on a
# fixed grid, evenly spaced on the log scale, and a clock between two of them mixes the averages
# around each. So the answer moves smoothly, and the app can work each grid clock out once.
GRID, REACH = 0.1, 2
ALL_NEARBY, NO_NEARBY = 780, 900  # seconds left in the game; blended in between


def tree_matrix(s: State, baseline: np.ndarray) -> np.ndarray:
    left = share_left(s)
    columns = {
        **s,
        "baseline": baseline,
        "spread_now": s["favored_by"] * np.exp(-4 * (1 - left)),
        "game_seconds": left * 3600,
    }
    return np.column_stack([columns[c] for c in TREE_FEATURES]).astype(np.float32)


def boost(data: xgb.DMatrix, settings: TreeSettings) -> xgb.Booster:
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
    return xgb.train(params, data, num_boost_round=settings.rounds)


@dataclass
class Trees:
    baseline: Baseline
    booster: xgb.Booster
    early: int

    def predict(self, s: State) -> np.ndarray:
        seconds = share_left(s) * 3600
        late = np.interp(seconds, [ALL_TREES, FEW_TREES], [1, 0])
        nearby = np.interp(seconds, [ALL_NEARBY, NO_NEARBY], [1, 0])
        steps = self._steps(s, late)
        soon = nearby > 0
        if soon.any():
            near = {k: v[soon] for k, v in s.items()}
            place = np.log(np.maximum(near["half_seconds"], 1)) / GRID
            first = np.floor(place)
            past = place - first
            total = np.zeros(len(place))
            for k in range(-REACH, REACH + 2):
                share = np.where(k == -REACH, 1 - past, np.where(k == REACH + 1, past, 1.0))
                clock = np.exp((first + k) * GRID)
                total += share * self._steps({**near, "half_seconds": clock}, late[soon])
            smooth = total / (2 * REACH + 1)
            steps[soon] += nearby[soon] * (smooth - steps[soon])
        return expit(self.baseline.margin(s) + steps)

    def _steps(self, s: State, late: np.ndarray) -> np.ndarray:
        """What the trees add to the baseline."""
        if not len(late):
            return late.copy()
        margin = self.baseline.margin(s)
        data = xgb.DMatrix(tree_matrix(s, margin), base_margin=np.zeros(len(margin)))
        few, every = (
            self.booster.predict(data, output_margin=True, iteration_range=(0, n)).astype(float)
            for n in (self.early, self.booster.num_boosted_rounds())
        )
        return (1 - late) * few + late * every

    @classmethod
    def fit(cls, s: State, y: np.ndarray, w: np.ndarray, settings: TreeSettings) -> "Trees":
        baseline = Baseline.fit(s, y, w)
        margin = baseline.margin(s)
        data = xgb.DMatrix(tree_matrix(s, margin), label=y, weight=w, base_margin=margin)
        booster = boost(data, settings)
        return cls(baseline, booster, min(settings.early, settings.rounds))


# --- Additive -------------------------------------------------------------------------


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


def base_terms(s: State) -> tuple[list[tuple], list[tuple]]:
    """The first version's terms, as (curve, input, multipliers).

    Weights on the first list can't be negative, its curves rise and its multipliers are never
    negative, so a better state can't lower the total."""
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


def late_terms(s: State) -> tuple[list[tuple], list[tuple]]:
    """The same, with the score and field position followed more closely as time runs out."""
    seconds = share_left(s) * 3600
    now, last, late, early = (np.exp(-seconds / t) for t in (40, 120, 600, 1500))
    diff = s["score_diff"]
    reach = [(diff >= k) * w for k in (-8, -3, -2, 1, 4) for w in (now, late)]
    rising, free = base_terms(s)
    return [
        *rising,
        (KEY_LEADS, diff, [now, early]),
        (FIELD, -s["yards_to_goal"], [(diff >= 1) * last, (diff >= 4) * last, *reach]),
    ], [*free, (Line(), np.ones_like(diff), [now, early])]


Terms = Callable[[State], tuple[list[tuple], list[tuple]]]


@dataclass
class Additive:
    weights: np.ndarray
    terms: Terms = late_terms

    def predict(self, s: State) -> np.ndarray:
        n = len(s["score_diff"])
        out = np.zeros(n)
        for i in range(0, n, CHUNK):
            rising, free = self.terms({k: v[i : i + CHUNK] for k, v in s.items()})
            total, used = 0.0, 0
            for curve, x, by in rising + free:
                size = curve.size * len(by)
                w = self.weights[used : used + size].reshape(len(by), curve.size).T
                total = total + np.einsum("ij,ji->i", curve.mixed(x, w), np.stack(by))
                used += size
            out[i : i + CHUNK] = expit(total)
        return out

    @staticmethod
    def matrix(s: State, terms: Terms = late_terms) -> tuple[np.ndarray, int]:
        """One column per weight, and how many of them come from the rising terms."""
        rising, free = terms(s)
        blocks = [curve.columns(x) * m[:, None] for curve, x, by in rising + free for m in by]
        count = sum(curve.size * len(by) for curve, _, by in rising)
        return np.column_stack(blocks), count

    @classmethod
    def fit(
        cls, s: State, y: np.ndarray, w: np.ndarray, ridge: float, terms: Terms = late_terms
    ) -> "Additive":
        x, positive = cls.matrix(s, terms)
        w = w / w.sum()

        def loss(b: np.ndarray) -> tuple[float, np.ndarray]:
            m = x @ b
            value = w @ (np.logaddexp(0, m) - y * m) + ridge * b @ b
            return float(value), x.T @ (w * (expit(m) - y)) + 2 * ridge * b

        bounds = [(0, None)] * positive + [(None, None)] * (x.shape[1] - positive)
        start = np.full(x.shape[1], 0.01)
        options = {"maxiter": 1500, "maxfun": 2000}
        found = minimize(loss, start, jac=True, bounds=bounds, method="L-BFGS-B", options=options)
        return cls(found.x, terms)


# --- Both ----------------------------------------------------------------------------------------

RIDGE = 1e-5


@dataclass
class Blend:
    """The average of the two, on the log-odds scale."""

    additive: Additive
    trees: Trees

    def predict(self, s: State) -> np.ndarray:
        parts = [np.clip(m.predict(s), 1e-6, 1 - 1e-6) for m in (self.additive, self.trees)]
        return expit((logit(parts[0]) + logit(parts[1])) / 2)

    @classmethod
    def fit(cls, s: State, y: np.ndarray, w: np.ndarray) -> "Blend":
        return cls(Additive.fit(s, y, w, RIDGE), Trees.fit(s, y, w, TreeSettings()))

    def to_dict(self) -> dict:
        return {
            "additive": np.round(self.additive.weights, 6).tolist(),
            "baseline": self.trees.baseline.params.tolist(),
            "early": self.trees.early,
            "trees": base64.b64encode(self.trees.booster.save_raw("ubj")).decode(),
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Blend":
        booster = xgb.Booster()
        booster.load_model(bytearray(base64.b64decode(d["trees"])))
        trees = Trees(Baseline(np.array(d["baseline"])), booster, d["early"])
        return cls(Additive(np.array(d["additive"])), trees)


def fit_first_down(first_downs: pl.DataFrame, draws: dict[str, int] | None = None) -> Blend:
    check_unsealed(first_downs)
    s, w = inputs(first_downs), row_weights(first_downs, draws)
    keep = (w > 0) & ~can_kneel_out(s)
    y = first_downs["won"].to_numpy()
    return Blend.fit({k: v[keep] for k, v in s.items()}, y[keep], w[keep])
