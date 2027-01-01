"""Going for it: does it convert, and where does the play end?

Three parts, each chosen in nfl.fourth.search:

- `convert`: the chance of a first down or touchdown. Third and fourth downs train together, with
  a distance curve of its own for fourth down and another for a desperate one. A shorter distance,
  more room to the goal line, a better spread and a higher total can only raise it.
- `gain`: how far past the line a conversion goes, one yard at a time. Reaching the goal line is a
  touchdown, so the same curve gives the chance of scoring.
- `Failures`: where the other team takes over, from fourth downs of a similar distance.

Plus the clock: how long passes before the next snap, and whether someone spends a timeout.
"""

from dataclasses import dataclass

import numpy as np
import polars as pl

from nfl.fourth.data import play_lengths, typical_seconds
from nfl.wp.data import row_weights
from nfl.wp.first_down import Additive, Curve, Line, Steps

State = dict[str, np.ndarray]
INPUTS = ["yards_to_go", "yards_to_goal", "favored_by", "total", "score_diff", "half_seconds"]
RIDGE = 1e-6


def inputs(frame: pl.DataFrame) -> State:
    s = {c: frame[c].cast(pl.Float64).to_numpy() for c in [*INPUTS, "fourth", "qtr"]}
    return s | {"desperate": desperate(s["qtr"], s["score_diff"], s["half_seconds"])}


def desperate(quarter: np.ndarray, diff: np.ndarray, seconds: np.ndarray) -> np.ndarray:
    """Fourth quarter and so far behind that a punt or a field goal is no real choice."""
    behind = ((diff < 0) & (seconds <= 120)) | ((diff <= -9) & (seconds <= 600)) | (diff <= -17)
    return ((quarter == 4) & behind) * 1.0


# --- Does it convert? ----------------------------------------------------------------------------

DISTANCE = Curve(*[-np.log(d) for d in (30, 20, 14, 10, 7, 5, 3, 2, 1)])
ROOM = Curve(0, 3, 8, 15, 30)  # yards of field beyond the line
ANY_ROOM = Steps(1)  # not goal to go
SCORE = Curve(-28, -14, -7, 0, 7, 14, 28)


def convert_terms(s: State) -> tuple[list[tuple], list[tuple]]:
    """Terms for `Additive`: those that can only help a team, then those free to go either way."""
    fourth, desperate = s["fourth"], s["desperate"]
    one, near = np.ones_like(fourth), -np.log(s["yards_to_go"])
    room = s["yards_to_goal"] - s["yards_to_go"]
    ending = np.exp(-s["half_seconds"] / 60)
    rising = [
        (DISTANCE, near, [one, 1 - fourth, fourth * (1 - desperate), fourth * desperate]),
        (Line(), near, [ending, 1 - ending]),
        (ROOM, room, [one]),
        (ANY_ROOM, room, [one, fourth]),
        (Line(), s["favored_by"] / 10, [one]),
        (Line(), s["total"] / 10, [one]),
    ]
    free = [
        (Line(), one, [one, fourth, desperate, fourth * desperate, ending, ending * fourth]),
        (SCORE, s["score_diff"], [one]),
    ]
    return rising, free


# --- How far past the line? ----------------------------------------------------------------------

DISTANCES = [1, 2, 4, 6, 10, 15]  # distances grouped by upper edge
TYPICAL = np.log([1, 2, 3.4, 5.5, 8.5, 12.5, 19])
FARTHEST, CLOSE = 60, 30  # past this many yards, and with this much field left, all look alike
FIELD = 98
PAST = Curve(0, 1, 2, 4, 7, 12, 20, 35, 60)
LEFT = Curve(1, 2, 3, 5, 10, 20, 30)
GAIN_BINS = [0, 1, 2, 3, 5, 8, 13, 21, 36]  # first yard of each group the engine values


def gain_terms(s: State) -> tuple[list[tuple], list[tuple]]:
    past, left, distance, fourth = s["past"], s["left"], s["distance"], s["fourth"]
    one, start, short = np.ones_like(past), np.exp(-past / 3), (distance == 0) * 1.0
    free = [
        (PAST, past, [one, distance, short, fourth]),
        (LEFT, left, [one, start, short]),
        (Line(), one, [one, distance, start, start * distance, short, short * start]),
        (Line(), one, [fourth, fourth * start, short * fourth, short * fourth * start]),
    ]
    return [], free


def _gain_inputs(past: np.ndarray, left: np.ndarray, group: np.ndarray, fourth) -> State:
    past = np.minimum(past, FARTHEST).astype(float)
    return {
        "past": past, "left": np.clip(left, 1, CLOSE).astype(float), "distance": TYPICAL[group],
        "fourth": np.broadcast_to(np.asarray(fourth, float), past.shape), "score_diff": past,
    }  # fmt: skip


def conversions(goes: pl.DataFrame) -> pl.DataFrame:
    """Conversions with field beyond the line, and how many yards of it the play covered."""
    room = pl.col("yards_to_goal") - pl.col("yards_to_go")
    scored = (pl.col("touchdown") == "own").fill_null(False)
    return goes.filter(
        pl.col("success") & (room > 0) & (scored | pl.col("next_spot").is_not_null())
    ).with_columns(
        room=room.cast(pl.Int64),
        scored=scored,
        # A penalty can give a first down short of the line: count that as reaching it.
        past=pl.when(scored)
        .then(room)
        .otherwise((room - pl.col("next_spot")).clip(0, room - 1))
        .cast(pl.Int64),
    )


def fit_gain(goes: pl.DataFrame) -> Additive:
    """The chance a play that got this far stops here, from every yard of every conversion."""
    rows = conversions(goes)
    past, room, scored, w = (rows[c].to_numpy() for c in ("past", "room", "scored", "w"))
    group = np.searchsorted(DISTANCES, rows["yards_to_go"].to_numpy())
    steps = np.where(scored, room, past + 1)
    i = np.repeat(np.arange(len(past)), steps)
    yard = np.arange(steps.sum()) - np.repeat(np.cumsum(steps) - steps, steps)
    stopped = ~scored[i] & (yard == past[i])
    shape = (FARTHEST + 1, CLOSE + 1, len(TYPICAL), 2)
    fourth = rows["fourth"].to_numpy().astype(int)
    cell = np.ravel_multi_index(
        (np.minimum(yard, FARTHEST), np.minimum(room[i] - yard, CLOSE), group[i], fourth[i]), shape
    )
    n = np.bincount(cell, w[i], np.prod(shape))
    stops = np.bincount(cell, w[i] * stopped, np.prod(shape))
    used = np.flatnonzero(n)
    k, left, g, f = np.unravel_index(used, shape)
    x = _gain_inputs(k, left, g, f)
    return Additive.fit(x, stops[used] / n[used], n[used], RIDGE, gain_terms)


def survival(gain: Additive, yards_to_go: np.ndarray, room: np.ndarray, fourth=1.0) -> np.ndarray:
    """For each conversion, the chance it goes at least 0, 1, 2 … yards past the line."""
    group = np.searchsorted(DISTANCES, yards_to_go)
    # Few situations differ, so work each one out once.
    pairs = np.stack([group, np.maximum(room, 1).astype(int)], 1)
    unique, back = np.unique(pairs, axis=0, return_inverse=True)
    yard = np.tile(np.arange(FIELD), len(unique))
    g, r = (np.repeat(unique[:, j], FIELD) for j in (0, 1))
    stop = gain.predict(_gain_inputs(yard, r - yard, g, fourth)).reshape(-1, FIELD)
    alive = np.cumprod(np.column_stack([np.ones(len(unique)), 1 - stop]), axis=1)
    return alive[back.ravel()]


# --- Failures ------------------------------------------------------------------------------------

SIMILAR = 0.35  # how alike two distances must be to share evidence, on the log scale
NET_BIN = 5
LONGEST = 25


@dataclass
class Failures:
    """Where failures end, as yards gained or lost from the line of scrimmage, by distance."""

    net: list[np.ndarray]
    chance: list[np.ndarray]
    returned: float  # share brought back for a touchdown

    @classmethod
    def fit(cls, goes: pl.DataFrame) -> "Failures":
        failed = goes.filter((pl.col("fourth") == 1) & ~pl.col("success"))
        w = failed["w"].to_numpy()
        returned = (failed["touchdown"] == "opponent").fill_null(False).to_numpy()
        rows = failed.filter((pl.col("kept") == False) & pl.col("next_spot").is_not_null())  # noqa: E712
        net = (rows["yards_to_goal"] - (100 - rows["next_spot"])).to_numpy()
        bins = np.rint(net / NET_BIN).astype(int)
        bins -= bins.min()
        nets, chances = [], []
        for distance in range(1, LONGEST + 1):
            gap = np.log(rows["yards_to_go"].to_numpy()) - np.log(distance)
            k = rows["w"].to_numpy() * np.exp(-0.5 * (gap / SIMILAR) ** 2)
            total = np.bincount(bins, k)
            keep = total > 0.002 * total.sum()
            nets.append(np.bincount(bins, k * net)[keep] / total[keep])
            chances.append(total[keep] / total[keep].sum())
        return cls(nets, chances, float(w @ returned / w.sum()))

    def at(self, distance: float) -> tuple[np.ndarray, np.ndarray]:
        i = int(np.clip(round(distance), 1, LONGEST)) - 1
        return self.net[i], self.chance[i]


# --- Clock ---------------------------------------------------------------------------------------

PACES = [
    "normal", "chasing", "leading", "hurrying", "hurrying, no timeouts", "last seconds",
    "last seconds, no timeouts", "protecting",
]  # fmt: skip
CLOCK_BINS = [9, 20, 32]
# A leader's first down can end the game or fall a second short, so its times are kept to the second
# where most plays are.
LEADER_BINS = [5, 6, 7, 9, 14, 20, 32, 38, 41, 42, 43, 44, 45, 46, 48]
LEADING = ("leading", "protecting")
# With less time left the half often ends first, which hides how long plays take.
LAST, UNCUT = 40, 20


def pace(
    quarter: np.ndarray, diff: np.ndarray, seconds: np.ndarray, timeouts: np.ndarray
) -> np.ndarray:
    """How much hurry the team with the ball is in, as a place in `PACES`."""
    fourth, last = quarter == 4, seconds <= 120
    hurry = 3 + 2 * (seconds <= LAST) + (timeouts == 0)
    return np.select(
        [
            fourth & (diff > 0) & last,
            ((quarter == 2) | fourth) & last,
            fourth & (diff > 0) & (seconds <= 300),
            fourth & (diff < 0) & (seconds <= 600),
        ],
        [7, hurry, 2, 1],
        0,
    )


@dataclass
class Clock:
    """Ways the clock can run after a conversion, by pace: seconds, timeouts, chance."""

    ways: list[np.ndarray]  # rows of seconds, own timeouts, their timeouts, chance
    stop: dict[str, float]  # seconds a play takes when it stops the clock
    lengths: dict[str, list[list[float]]]  # the same as a spread: seconds and how often

    @classmethod
    def fit(cls, goes: pl.DataFrame) -> "Clock":
        rows = goes.filter(
            (pl.col("outcome") == "first_down")
            & pl.col("seconds").is_not_null()
            & pl.col("timeouts_used").is_not_null()
            & (pl.col("half_seconds") > UNCUT)
            & (pl.col("qtr") <= 4)
        )
        at = pace(*(rows[c].to_numpy() for c in ("qtr", "score_diff", "half_seconds", "timeouts")))
        seconds, w = rows["seconds"].to_numpy(), rows["w"].to_numpy()
        own, theirs = (
            rows[c].to_numpy().astype(int) for c in ("timeouts_used", "opponent_timeouts_used")
        )
        ways = []
        for p, name in enumerate(PACES):
            bins, rare = (LEADER_BINS, 0.002) if name in LEADING else (CLOCK_BINS, 0.01)
            shape = (len(bins) + 1, 2, 2)
            cell = np.ravel_multi_index((np.searchsorted(bins, seconds), own, theirs), shape)
            k = w * (at == p)
            n = np.bincount(cell, k, np.prod(shape))
            keep = np.flatnonzero(n > rare * n.sum())
            _, mine, other = np.unravel_index(keep, shape)
            mean = np.bincount(cell, k * seconds, np.prod(shape))[keep] / n[keep]
            ways.append(np.column_stack([mean, mine, other, n[keep] / n[keep].sum()]))
        fourth = goes.filter(pl.col("fourth") == 1)
        return cls(
            ways,
            {
                "touchdown": typical_seconds(fourth.filter(pl.col("touchdown") == "own")),
                "failure": typical_seconds(fourth.filter(~pl.col("success"))),
                "penalty": typical_seconds(
                    fourth.filter(pl.col("outcome") == "first_down_penalty")
                ),
            },
            {
                "touchdown": play_lengths(fourth.filter(pl.col("touchdown") == "own")),
                "failure": play_lengths(fourth.filter(~pl.col("success"))),
            },
        )

    def at(self, pace: int, timeouts: float, opponent_timeouts: float) -> np.ndarray:
        """The ways open to teams with these timeouts left."""
        rows = self.ways[pace]
        rows = rows[(rows[:, 1] <= timeouts) & (rows[:, 2] <= opponent_timeouts)]
        return np.column_stack([rows[:, :3], rows[:, 3] / rows[:, 3].sum()])


# --- All together --------------------------------------------------------------------------------


@dataclass
class Go:
    convert: Additive
    gain: Additive
    failures: Failures
    clock: Clock
    goal_penalty: float  # share of goal-to-go conversions that are penalties, not touchdowns
    goal_penalty_spot: float  # where those leave the ball, as a share of the distance

    @classmethod
    def fit(cls, goes: pl.DataFrame, draws: dict[str, int] | None = None) -> "Go":
        goes = goes.with_columns(w=pl.Series(row_weights(goes, draws))).filter(pl.col("w") > 0)
        y, w = goes["success"].cast(pl.Float64).to_numpy(), goes["w"].to_numpy()
        goal = goes.filter(pl.col("success") & (pl.col("yards_to_go") == pl.col("yards_to_goal")))
        penalty = goal.filter(pl.col("next_spot").is_not_null())

        def total(rows: pl.DataFrame, column: str) -> float:
            return float((rows[column] * rows["w"]).sum())

        return cls(
            Additive.fit(inputs(goes), y, w, RIDGE, convert_terms),
            fit_gain(goes),
            Failures.fit(goes),
            Clock.fit(goes),
            float(penalty["w"].sum() / goal["w"].sum()),
            total(penalty, "next_spot") / total(penalty, "yards_to_goal"),
        )

    def success(self, s: State) -> np.ndarray:
        """The chance a fourth down converts."""
        one = np.ones_like(s["yards_to_go"])
        flag = desperate(s["quarter"], s["score_diff"], s["seconds_left"])
        now = {"half_seconds": s["seconds_left"], "fourth": one, "desperate": flag}
        return self.convert.predict({**s, **now})

    def outcomes(self, s: State) -> list[tuple]:
        """Rows of: fourth down, name, result, chance, spot, seconds, both teams' timeouts."""
        converts = self.success(s)
        distance, line = s["yards_to_go"], s["yards_to_goal"]
        room = np.rint(line - distance).astype(int)
        reach = survival(self.gain, distance, room)
        # Teams hurry in overtime as they do late in the fourth quarter.
        quarter = np.minimum(s["quarter"], 4)
        at = pace(quarter, s["score_diff"], s["seconds_left"], s["timeouts"])
        stop, rows = self.clock.stop, []
        for i, p in enumerate(converts):
            if room[i] <= 0:
                spot = max(1.0, self.goal_penalty_spot * line[i])
                penalty = p * self.goal_penalty
                rows.append((i, "touchdown", "touchdown", p - penalty, np.nan, stop["touchdown"]))
                rows.append((i, "first_down", "first_down", penalty, spot, stop["penalty"]))
            else:
                alive = p * reach[i, : room[i] + 1]
                rows.append((i, "touchdown", "touchdown", alive[-1], np.nan, stop["touchdown"]))
                here = alive[:-1] - alive[1:]
                ways = self.clock.at(at[i], s["timeouts"][i], s["opponent_timeouts"][i])
                for low, high in zip(GAIN_BINS, [*GAIN_BINS[1:], FIELD], strict=True):
                    part = here[low:high]
                    if part.sum() <= 0:
                        continue
                    past = part @ np.arange(low, low + len(part)) / part.sum()
                    for seconds, mine, theirs, chance in ways:
                        rows.append(
                            (i, "first_down", "first_down", part.sum() * chance,
                             room[i] - past, seconds, mine, theirs)
                        )  # fmt: skip
            fails, used = 1 - p, stop["failure"]
            back = fails * self.failures.returned
            rows.append((i, "return_touchdown", "return_touchdown", back, np.nan, used))
            for net, chance in zip(*self.failures.at(distance[i]), strict=True):
                spot = 100 - (line[i] - net)
                share = (fails - back) * chance
                if spot <= 0:  # driven back past their own goal line
                    rows.append((i, "safety", "safety", share, np.nan, used))
                else:  # a ball lost in the other end zone comes out to the 20
                    spot = 80.0 if spot >= 100 else spot
                    rows.append((i, "stopped", "turnover", share, max(spot, 1.0), used))
        return rows

    def lengths(self, result: str) -> list[list[float]] | None:
        """How long a play with this result takes, or None if `outcomes` already says."""
        if result == "first_down":
            return None
        return self.clock.lengths["touchdown" if result == "touchdown" else "failure"]

    def to_dict(self) -> dict:
        return {
            "convert": np.round(self.convert.weights, 5).tolist(),
            "gain": np.round(self.gain.weights, 5).tolist(),
            "fail_net": [np.round(x, 2).tolist() for x in self.failures.net],
            "fail_chance": [np.round(x, 5).tolist() for x in self.failures.chance],
            "returned": self.failures.returned,
            "clock": [np.round(x, 4).tolist() for x in self.clock.ways],
            "stop": self.clock.stop,
            "lengths": self.clock.lengths,
            "goal_penalty": [self.goal_penalty, self.goal_penalty_spot],
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Go":
        chance = [np.array(x) / sum(x) for x in d["fail_chance"]]
        return cls(
            Additive(np.array(d["convert"]), convert_terms),
            Additive(np.array(d["gain"]), gain_terms),
            Failures([np.array(x) for x in d["fail_net"]], chance, d["returned"]),
            Clock([np.array(x) for x in d["clock"]], d["stop"], d["lengths"]),
            *d["goal_penalty"],
        )
