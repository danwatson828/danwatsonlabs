"""Overtime, played out drive by drive under each season's rules.

How a drive ends is learned from regulation, because only a few dozen overtime games have been
played under today's rules. Then the rules decide what each ending means:

- `any_score`: any score wins, from the first drive.
- `fg_answer`: a first-drive touchdown wins; a first-drive field goal gives the other team a drive.
- `both_possess`: both teams get the ball, whatever the first one does. Level after that, any
  score wins.

A regular-season game still level when the clock runs out is a tie, worth half a win. In the
playoffs play goes on, so the clock doesn't matter.
"""

from dataclasses import dataclass, field

import numpy as np
import polars as pl
from scipy.special import softmax
from sklearn.linear_model import LogisticRegression

from nfl.wp.data import check_unsealed, row_weights
from nfl.wp.kickoff import KICKING_TD, RECEIVED, RECOVERED, RETURN_TD, Kickoffs, kickoff_era

OUTCOMES = ["touchdown", "field_goal", "opponent_score", "no_score"]
TD, FG, OPP, NONE = range(4)
# What the team with the ball needs. Teams play differently when a field goal is enough, and again
# when they lose without one.
NORMAL, ANY_SCORE, NEEDS_TD, NEEDS_SCORE = range(4)

STEP = 30  # seconds
STEPS = 31  # 0 to 900 seconds
SPOTS = np.arange(5, 100, 10.0)
LONGEST = 20  # steps in the longest drive kept
DEFICITS = (3, 6, 7, 8)  # what a team can trail by when it gets its one answer

# Regulation situations that stand in for each need, by score and seconds left in the game.
ANY_SCORE_WINDOW, NEEDS_TD_WINDOW = 300, 600
UNHURRIED = 600  # drives starting with this long left in the half show how long drives take


def answers(rule: str) -> tuple[int, ...]:
    """Deficits after the first possession that still leave the other team a drive."""
    return {"any_score": (), "fg_answer": (3,), "both_possess": DEFICITS}[rule]


def _design(
    spot: np.ndarray, need: np.ndarray, seconds: np.ndarray, spread: np.ndarray, season: np.ndarray
) -> np.ndarray:
    near = (100 - spot) / 100
    ramps = [np.clip((k - spot) / 10, 0, 1) for k in (15, 25, 35, 45, 60, 75, 90)]
    fast, slow = np.exp(-seconds / 60), np.exp(-seconds / 200)
    needs_td, needs_score = (need == NEEDS_TD) * 1.0, (need == NEEDS_SCORE) * 1.0
    any_score = (need == ANY_SCORE) + needs_score
    in_range = np.clip((45 - spot) / 20, 0, 1)
    return np.column_stack([
        near, *ramps, spread / 10, (season - 2010) / 10,
        any_score, any_score * near, any_score * in_range,
        needs_td, needs_td * near, needs_td * in_range,
        needs_score, needs_score * near, needs_score * in_range,
        fast, fast * near, fast * in_range, slow, slow * near, slow * in_range,
    ])  # fmt: skip


def _need(rows: pl.DataFrame) -> np.ndarray:
    """-1 for fourth-quarter drives that tell us little about overtime, such as killing a clock."""
    diff, left = rows["score_diff"].to_numpy(), rows["half_seconds"].to_numpy()
    fourth = rows["qtr"].to_numpy() == 4
    any_score = fourth & (diff == 0) & (left <= ANY_SCORE_WINDOW)
    needs_score = fourth & (diff >= -3) & (diff < 0) & (left <= ANY_SCORE_WINDOW)
    needs_td = fourth & (diff >= -8) & (diff <= -4) & (left <= NEEDS_TD_WINDOW)
    other = np.where(fourth & (left <= NEEDS_TD_WINDOW), -1, NORMAL)
    return np.select([any_score, needs_td, needs_score], [ANY_SCORE, NEEDS_TD, NEEDS_SCORE], other)


@dataclass
class Drives:
    """How a drive ends from a first down, how long it takes, and where the other team starts."""

    coef: np.ndarray
    intercept: np.ndarray
    last_season: int
    lengths: np.ndarray  # outcome x spot x steps
    next_spots: np.ndarray  # spot x opponent's spot

    def outcomes(self, need: int, seconds: np.ndarray, spread: float, season: int) -> np.ndarray:
        """Chances by time left, spot and outcome."""
        t, spot = np.meshgrid(seconds, SPOTS, indexing="ij")
        x = _design(
            spot.ravel(),
            np.full(spot.size, need),
            t.ravel(),
            np.full(spot.size, spread),
            np.full(spot.size, min(season, self.last_season)),
        )
        return softmax(x @ self.coef.T + self.intercept, axis=1).reshape(*spot.shape, 4)

    @classmethod
    def fit(cls, first_downs: pl.DataFrame, draws: dict[str, int] | None = None) -> "Drives":
        check_unsealed(first_downs)
        rows = first_downs.with_columns(
            w=pl.Series(row_weights(first_downs, draws)), need=pl.Series(_need(first_downs))
        ).filter((pl.col("w") > 0) & (pl.col("need") >= 0) & pl.col("drive_outcome").is_not_null())
        spot, seconds = rows["yards_to_goal"].to_numpy(), rows["half_seconds"].to_numpy()
        outcome = rows["drive_outcome"].replace_strict(OUTCOMES, range(4)).to_numpy()
        w = rows["w"].to_numpy()
        # The first version used the default solver with a loose tolerance, which stopped early and
        # left chances up to 27 points from the answer. This one finishes, in about 4 seconds.
        model = LogisticRegression(C=1.0, solver="newton-cholesky", tol=1e-6)
        x = _design(
            spot, rows["need"].to_numpy(), seconds,
            rows["favored_by"].to_numpy(), rows["season"].to_numpy().astype(float),
        )  # fmt: skip
        model.fit(x, outcome, sample_weight=w)

        # Clock and field position after the drive, from drives no clock cut short.
        free = (rows["need"].to_numpy() == NORMAL) & (seconds >= UNHURRIED)
        ends = rows["drive_seconds"].to_numpy()
        after = rows["next_spot"].to_numpy()
        at = np.clip(spot // 10, 0, 9).astype(int)
        lengths = np.full((4, len(SPOTS), LONGEST), 1e-3)
        timed = free & np.isfinite(ends) & (ends >= 0)
        steps = np.clip(np.rint(ends[timed] / STEP), 1, LONGEST).astype(int) - 1
        np.add.at(lengths, (outcome[timed], at[timed], steps), w[timed])
        next_spots = np.full((len(SPOTS), len(SPOTS)), 1e-3)
        lost = free & (outcome == NONE) & np.isfinite(after)
        np.add.at(next_spots, (at[lost], np.clip(after[lost] // 10, 0, 9).astype(int)), w[lost])
        return cls(
            model.coef_,
            model.intercept_,
            int(rows["season"].max()),
            lengths / lengths.sum(2, keepdims=True),
            next_spots / next_spots.sum(1, keepdims=True),
        )

    def to_dict(self) -> dict:
        return {k: np.round(v, 5).tolist() for k, v in vars(self).items()}

    @classmethod
    def from_dict(cls, d: dict) -> "Drives":
        last = int(d["last_season"])
        arrays = {k: np.array(v) for k, v in d.items() if k != "last_season"}
        return cls(last_season=last, **arrays)


@dataclass
class TryRates:
    """League rates, used only where a try sits between a touchdown and the next kickoff."""

    extra_point: dict[int, float]  # by the line it is kicked from
    two_point: float

    def kick(self, season: int) -> float:
        return self.extra_point[15 if season >= 2015 else 2]


@dataclass
class Solved:
    """Win probability for the team with the ball, by time left and spot. Two teams: 0 and 1."""

    level: list[np.ndarray]  # level, any score wins
    behind: dict[int, list[np.ndarray]]  # the one answer drive, by deficit
    first: list[np.ndarray]  # the first possession
    level_kick: list[np.ndarray]  # receiving, level, any score wins
    behind_kick: dict[int, list[np.ndarray]]
    first_kick: list[np.ndarray]


def _at(values: np.ndarray, seconds: np.ndarray, spot: np.ndarray) -> np.ndarray:
    """Read a table between its grid points."""
    rows = values.shape[0]
    i = np.clip(np.asarray(seconds, float) / STEP, 0, rows - 1)
    j = np.clip((np.asarray(spot, float) - SPOTS[0]) / 10, 0, len(SPOTS) - 1)
    i0, j0 = np.floor(i).astype(int), np.floor(j).astype(int)
    i1, j1 = np.minimum(i0 + 1, rows - 1), np.minimum(j0 + 1, len(SPOTS) - 1)
    a, b = i - i0, j - j0
    top = values[i0, j0] * (1 - b) + values[i0, j1] * b
    return top * (1 - a) + (values[i1, j0] * (1 - b) + values[i1, j1] * b) * a


@dataclass
class Overtime:
    drives: Drives
    kickoffs: Kickoffs
    tries: TryRates
    _solved: dict = field(default_factory=dict, repr=False)

    def solve(self, rule: str, playoff: bool, season: int, spread: float) -> Solved:
        """Every overtime value for one matchup. `spread` is points team 0 is favored by."""
        key = (rule, playoff, min(season, self.drives.last_season), season >= 2015,
               kickoff_era(season), round(spread * 2) / 2)  # fmt: skip
        if key not in self._solved:
            self._solved[key] = self._solve(rule, playoff, season, key[-1])
        return self._solved[key]

    def _solve(self, rule: str, playoff: bool, season: int, spread: float) -> Solved:
        # With no clock (playoffs) there is one row of values, solved by repeating until it settles.
        seconds = np.array([1e6]) if playoff else np.arange(STEPS) * float(STEP)
        n = len(seconds)
        sides = (spread, -spread)
        d = self.drives
        chances = {
            need: [d.outcomes(need, seconds, s, season) for s in sides]
            for need in (NORMAL, ANY_SCORE, NEEDS_TD, NEEDS_SCORE)
        }
        shape = (n, len(SPOTS))

        def later(values: np.ndarray, outcome: int) -> np.ndarray:
            """Average `values` (by time left) over how long the drive takes, by starting spot."""
            if playoff:
                return np.repeat(values[:1, None], len(SPOTS), axis=1)
            left = np.maximum(np.arange(n)[:, None] - np.arange(1, LONGEST + 1), 0)
            return values[left] @ d.lengths[outcome].T

        # Level, any score wins.
        level = [np.full(shape, 0.5) for _ in sides]
        any_score = [c[:, :, TD] + c[:, :, FG] for c in chances[ANY_SCORE]]
        miss = [c[:, :, NONE] for c in chances[ANY_SCORE]]
        for i in range(60) if playoff else range(1, n):
            row = 0 if playoff else i
            left = np.zeros(1, int) if playoff else np.maximum(i - np.arange(1, LONGEST + 1), 0)
            lengths = np.ones((len(SPOTS), 1)) if playoff else d.lengths[NONE]
            new = []
            for me in (0, 1):
                theirs = 1 - level[1 - me][left]  # by time left, then their spot
                back = np.einsum("sl,lo,so->s", lengths, theirs, d.next_spots)
                new.append(any_score[me][row] + miss[me][row] * back)
            for me in (0, 1):
                level[me][row] = new[me]

        spread_ = self.kickoffs.era(season)

        def receive(mine: np.ndarray, theirs: np.ndarray, touchdown, kicking_touchdown=0.0):
            """Value of receiving a kickoff, by time left."""
            total = np.zeros(n)
            for result, spot, used, chance in zip(*vars(spread_).values(), strict=True):
                left = np.maximum(seconds - (0 if playoff else used), 0)
                here = np.full(n, spot)
                if result == RECEIVED:
                    total += chance * _at(mine, left, here)
                elif result == RECOVERED:
                    total += chance * (1 - _at(theirs, left, here))
                elif result == RETURN_TD:
                    total += chance * touchdown
                elif result == KICKING_TD:
                    total += chance * kicking_touchdown
            return total

        level_kick = [receive(level[me], level[1 - me], 1.0) for me in (0, 1)]

        # One drive to answer. A touchdown is followed by whichever try is worth more.
        made, two = self.tries.kick(season), self.tries.two_point
        behind: dict[int, list[np.ndarray]] = {}
        behind_kick: dict[int, list[np.ndarray]] = {}
        lost = np.ones(shape)  # what the other team is worth once this one has failed
        for deficit in DEFICITS:
            behind[deficit], behind_kick[deficit] = [], []
            for me in (0, 1):
                tied = 1 - level_kick[1 - me]

                def result(margin: int, tied: np.ndarray = tied) -> np.ndarray:
                    return tied if margin == 0 else np.full(n, float(margin > 0))

                lead = 6 - deficit
                kick = made * result(lead + 1) + (1 - made) * result(lead)
                run = two * result(lead + 2) + (1 - two) * result(lead)
                touchdown = np.maximum(kick, run)
                if deficit == 3:
                    c = chances[NEEDS_SCORE][me]
                    value = c[:, :, TD] + c[:, :, FG] * later(tied, FG)
                else:
                    # A field goal can't help here, so those drives go on for the touchdown.
                    c = chances[NEEDS_TD][me]
                    value = c[:, :, TD] / (1 - c[:, :, FG]) * later(touchdown, TD)
                if not playoff:
                    value[0] = 0.0
                behind[deficit].append(value)
                behind_kick[deficit].append(receive(value, lost, touchdown))

        # The first possession.
        if rule == "any_score":
            return Solved(level, behind, level, level_kick, behind_kick, level_kick)
        first, first_kick = [], []
        for me in (0, 1):
            c = chances[NORMAL][me]
            answer = {k: 1 - behind_kick[k][1 - me] for k in DEFICITS}
            scored = made * answer[7] + (1 - made) * answer[6]
            if rule == "fg_answer":
                scored = np.ones(n)
            # No score: the other team has the ball, level, and any score wins.
            theirs = np.stack(
                [later(1 - level[1 - me][:, o], NONE) for o in range(len(SPOTS))], axis=2
            )
            value = (
                c[:, :, TD] * later(scored, TD)
                + c[:, :, FG] * later(answer[3], FG)
                + c[:, :, NONE] * (theirs * d.next_spots).sum(2)
            )
            if not playoff:
                value[0] = 0.5
            first.append(value)
            first_kick.append(receive(value, level[1 - me], scored))
        return Solved(level, behind, first, level_kick, behind_kick, first_kick)

    def possession(
        self, solved: Solved, number: int, deficit: int, seconds: float, spot: float
    ) -> float:
        """A first down in overtime for team 0, on the first, second or a later possession."""
        table = solved.first if number == 1 else solved.level
        values = solved.behind[deficit][0] if deficit else table[0]
        return float(_at(values, np.array([seconds]), np.array([spot]))[0])

    def receiving(self, solved: Solved, number: int, deficit: int, seconds: float) -> float:
        """Team 0 about to receive a kickoff in overtime."""
        table = solved.first_kick if number == 1 else solved.level_kick
        values = solved.behind_kick[deficit][0] if deficit else table[0]
        i = np.arange(len(values)) * STEP
        return float(np.interp(seconds, i, values))

    def start(self, solved: Solved, seconds: float) -> float:
        """Before the coin toss: half the time each team receives."""
        i = np.arange(len(solved.first_kick[0])) * STEP
        mine, theirs = (float(np.interp(seconds, i, v)) for v in solved.first_kick)
        return (mine + 1 - theirs) / 2


def overtime_seconds(season: int, playoff: bool) -> int:
    return 600 if season >= 2017 and not playoff else 900


def overtime_rule(season: int, playoff: bool) -> str:
    """The same calendar as nfl.eras, for one season."""
    both, answer = (2022, 2010) if playoff else (2025, 2012)
    return "both_possess" if season >= both else "fg_answer" if season >= answer else "any_score"
