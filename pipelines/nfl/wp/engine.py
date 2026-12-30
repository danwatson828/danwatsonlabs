"""One function for the chance of winning from any state a decision can lead to.

    engine = load()
    engine.win_probability(State("first_down", season=2025, quarter=4, seconds_left=300, ...))

`win_probability` also takes a polars table with a column per `State` field, which is the fast way
to value many states. A state it can't value raises `UnknownState`; there is no default answer.
"""

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import polars as pl

from nfl.wp.data import SEALED_FROM, Tables, check_unsealed, row_weights
from nfl.wp.first_down import Blend, fit_first_down, with_clock_rules
from nfl.wp.kickoff import KICKING_TD, RECOVERED, RETURN_TD, Kickoffs, Spread
from nfl.wp.overtime import (
    Drives,
    Overtime,
    TryRates,
    answers,
    overtime_rule,
    overtime_seconds,
)

MODEL = Path(__file__).parents[3] / "data" / "nfl" / "win-probability.json"
FIRST_SEASON, LAST_SEASON = 1999, SEALED_FROM
KINDS = ("first_down", "kickoff", "free_kick", "touchdown", "regulation_over")
HALF = 1800.0


class UnknownState(ValueError):
    pass


@dataclass(frozen=True)
class State:
    """A state from one team's side. The answer is that team's chance of winning.

    `kind` says what happens next, and which team is meant:

    - `first_down`: the team has the ball, first and 10 or goal to go.
    - `kickoff`: the team is about to receive a kickoff. `free_kick`: the same, after a safety.
    - `touchdown`: the team just scored one and hasn't tried for the extra point or points.
      `score_diff` includes the six points.
    - `regulation_over`: the fourth quarter has ended. Level means overtime, before the coin toss.
    """

    kind: str
    season: int
    quarter: int  # 5 or more: overtime
    seconds_left: float  # in the half, or in the overtime period
    score_diff: int
    favored_by: float  # points the team was favored by before the game
    playoff: bool = False
    home: float = 0.5  # 1 at home, 0 away, 0.5 at a neutral site
    timeouts: int = 3
    opponent_timeouts: int = 3
    yards_to_goal: float | None = None  # first downs only
    receives_second_half: bool | None = None  # needed before halftime
    # Overtime only: 1 for the first possession, 2 for the second, 3 or more after that. On a
    # kickoff it's the possession about to start.
    possession: int | None = None


Arrays = dict[str, np.ndarray]


def _take(s: Arrays, mask: np.ndarray) -> Arrays:
    return {k: v[mask] for k, v in s.items()}


def _flip(s: Arrays) -> Arrays:
    """The same moment from the other team's side."""
    return {
        **s,
        "score_diff": -s["score_diff"],
        "favored_by": -s["favored_by"],
        "home": 1 - s["home"],
        "timeouts": s["opponent_timeouts"],
        "opponent_timeouts": s["timeouts"],
        "receives_second_half": s["first_half"] * (1 - s["receives_second_half"]),
    }


@dataclass
class Engine:
    first_down: Blend
    kickoffs: Kickoffs
    overtime: Overtime
    tries: TryRates
    trained_through: int

    # --- Public ----------------------------------------------------------------------------------

    def win_probability(self, states: State | pl.DataFrame) -> float | np.ndarray:
        if isinstance(states, State):
            frame = pl.DataFrame([asdict(states)], infer_schema_length=None)
            return float(self.win_probability(frame)[0])
        s = _checked(states)
        out = np.full(states.height, np.nan)
        extra = s["quarter"] >= 5
        for kind in KINDS:
            here = (s["kind"] == kind) & ~extra
            if here.any():
                rows = _take(s, here)
                out[here] = {
                    "first_down": self._first_down,
                    "kickoff": self._kickoff,
                    "free_kick": lambda r: self._kickoff(r, free=True),
                    "touchdown": self._touchdown,
                    "regulation_over": self._settle,
                }[kind](rows)
        if extra.any():
            out[extra] = self._in_overtime(_take(s, extra))
        if np.isnan(out).any():
            raise UnknownState(f"no value for {int(np.isnan(out).sum())} states")
        return out

    # --- Regulation ------------------------------------------------------------------------------

    def _first_down(self, s: Arrays) -> np.ndarray:
        out = np.zeros(len(s["half_seconds"]))
        over = s["half_seconds"] <= 0
        if over.any():
            out[over] = self._settle(_take(s, over))
        out[~over] = with_clock_rules(self.first_down.predict, _take(s, ~over))
        return out

    def _settle(self, s: Arrays) -> np.ndarray:
        """The half is over: a second-half kickoff, a result, or overtime.

        Many ways a late kick can go end in the same place, so each distinct one is valued once.
        """
        fields = ["season", "playoff", "score_diff", "favored_by", "home", "first_half",
                  "receives_second_half"]  # fmt: skip
        _, first, back = np.unique(
            np.column_stack([s[f] for f in fields]), axis=0, return_index=True, return_inverse=True
        )
        return self._settle_each(_take(s, first))[back.ravel()]

    def _settle_each(self, s: Arrays) -> np.ndarray:
        out = (np.sign(s["score_diff"]) + 1) / 2
        halftime = s["first_half"] == 1
        if halftime.any():
            h = _take(s, halftime)
            n = len(h["home"])
            h |= {"timeouts": np.full(n, 3.0), "opponent_timeouts": np.full(n, 3.0)}
            gets_it = h["receives_second_half"] == 1
            receiver = {k: np.where(gets_it, v, _flip(h)[k]) for k, v in h.items()}
            receiver |= {
                "first_half": np.zeros(n),
                "half_seconds": np.full(n, HALF),
                "receives_second_half": np.zeros(n),
            }
            value = self._kickoff(receiver)
            out[halftime] = np.where(gets_it, value, 1 - value)
        for i in np.flatnonzero(~halftime & (s["score_diff"] == 0)):
            season, playoff = int(s["season"][i]), bool(s["playoff"][i])
            solved = self.overtime.solve(
                overtime_rule(season, playoff), playoff, season, s["favored_by"][i]
            )
            out[i] = self.overtime.start(solved, overtime_seconds(season, playoff))
        return out

    def _kickoff(self, s: Arrays, free: bool = False, nested: bool = False) -> np.ndarray:
        """The chance for the team about to receive. `nested` is the kickoff after a kick was
        returned for a touchdown: too rare for its details to matter, so one average kick stands in
        for it."""
        out = np.zeros(len(s["half_seconds"]))
        over = s["half_seconds"] <= 0
        if over.any():
            out[over] = self._settle(_take(s, over))
        for season in np.unique(s["season"][~over]):
            here = ~over & (s["season"] == season)
            rows = _take(s, here)
            if free:
                out[here] = self._average(rows, self.kickoffs.free_kick)
                continue
            usual = self.kickoffs.era(int(season))
            if nested:
                out[here] = self._average(rows, usual.averaged())
                continue
            value = self._average(rows, usual)
            chance = self.kickoffs.onside_chance(
                rows["first_half"], rows["score_diff"], rows["half_seconds"]
            )
            late = chance > 0
            if late.any():
                onside = self._average(_take(rows, late), self.kickoffs.onside_kick(int(season)))
                value[late] = (1 - chance[late]) * value[late] + chance[late] * onside
            out[here] = value
        return out

    def _average(self, s: Arrays, spread: Spread) -> np.ndarray:
        """Win probability averaged over every way the kick can turn out."""
        n = len(s["half_seconds"])
        total, weight = np.zeros(n), 0.0
        for result in range(4):
            scored = result in (RETURN_TD, KICKING_TD)
            ways = np.flatnonzero(spread.result == result)
            if not len(ways):
                continue
            m = len(ways)
            rows = {k: np.repeat(v, m) for k, v in s.items()}
            left = np.maximum(rows["half_seconds"] - np.tile(spread.seconds[ways], n), 0)
            rows |= {"half_seconds": left, "yards_to_goal": np.tile(spread.start[ways], n)}
            if result in (RECOVERED, KICKING_TD):
                rows = _flip(rows)
            if scored:
                rows["score_diff"] = rows["score_diff"] + 6
                value = self._after_kick(rows, nested=True)
            else:
                value = self._first_down(rows)
            if result in (RECOVERED, KICKING_TD):
                value = 1 - value
            total += value.reshape(n, m) @ spread.chance[ways]
            weight += spread.chance[ways].sum()
        return total / weight

    def _then_kick_off(self, s: Arrays, points: int, nested: bool = False) -> np.ndarray:
        after = _flip({**s, "score_diff": s["score_diff"] + points})
        return 1 - self._kickoff(after, nested=nested)

    def _made(self, s: Arrays) -> np.ndarray:
        return np.array([self.tries.kick(int(y)) for y in s["season"]])

    def _after_kick(self, s: Arrays, nested: bool = False) -> np.ndarray:
        made = self._made(s)
        one, none = (self._then_kick_off(s, p, nested) for p in (1, 0))
        return made * one + (1 - made) * none

    def _touchdown(self, s: Arrays) -> np.ndarray:
        """The better of the two tries at league-average rates, until the try module exists."""
        none, one, two = (self._then_kick_off(s, p) for p in (0, 1, 2))
        made, converted = self._made(s), self.tries.two_point
        return np.maximum(made * one + (1 - made) * none, converted * two + (1 - converted) * none)

    # --- Overtime --------------------------------------------------------------------------------

    def _in_overtime(self, s: Arrays) -> np.ndarray:
        return np.array(
            [self._overtime_value({k: v[i] for k, v in s.items()}) for i in range(len(s["kind"]))]
        )

    def _overtime_value(self, r: dict) -> float:
        season, playoff = int(r["season"]), bool(r["playoff"])
        rule = overtime_rule(season, playoff)
        number, diff, seconds = int(r["possession"]), int(r["score_diff"]), r["seconds_left"]
        if r["kind"] == "touchdown":
            return self._overtime_touchdown(r, rule, number, diff)
        solved = self.overtime.solve(rule, playoff, season, r["favored_by"])
        if r["kind"] == "kickoff":
            # Scores that end the game leave no kickoff; the state still has an exact value.
            decided = diff != 0 and not (number == 2 and -diff in answers(rule))
            if decided or (seconds <= 0 and not playoff):
                return (np.sign(diff) + 1) / 2
            return self.overtime.receiving(solved, number, -diff, seconds)
        return self.overtime.possession(solved, number, -diff, seconds, r["yards_to_goal"])

    def _overtime_touchdown(self, r: dict, rule: str, number: int, diff: int) -> float:
        if number == 1 and rule != "both_possess" or number >= 3:
            return 1.0
        return max(self.overtime_tries(r, number, diff))

    def overtime_tries(self, r: dict, number: int, diff: int) -> tuple[float, float]:
        """After a touchdown that didn't end it: kick the extra point, or go for two."""

        def then(points: int) -> float:
            kick = {
                **r, "kind": "kickoff", "possession": number + 1,
                "score_diff": -(diff + points), "favored_by": -r["favored_by"],
            }  # fmt: skip
            return 1 - self._overtime_value(kick)

        made, converted = self.tries.kick(int(r["season"])), self.tries.two_point
        none, one, two = then(0), then(1), then(2)
        return made * one + (1 - made) * none, converted * two + (1 - converted) * none

    # --- Files -----------------------------------------------------------------------------------

    def save(self, path: Path = MODEL) -> None:
        body = {
            "trained_through": self.trained_through,
            "first_down": self.first_down.to_dict(),
            "kickoffs": self.kickoffs.to_dict(),
            "drives": self.overtime.drives.to_dict(),
            "tries": asdict(self.tries),
        }
        path.write_text(json.dumps(body, separators=(",", ":")) + "\n")


def load(path: Path = MODEL) -> Engine:
    d = json.loads(path.read_text())
    kick = {int(k): v for k, v in d["tries"]["extra_point"].items()}
    tries = TryRates(kick, d["tries"]["two_point"])
    kickoffs = Kickoffs.from_dict(d["kickoffs"])
    overtime = Overtime(Drives.from_dict(d["drives"]), kickoffs, tries)
    return Engine(Blend.from_dict(d["first_down"]), kickoffs, overtime, tries, d["trained_through"])


# --- Fitting -------------------------------------------------------------------------------------


def fit_tries(tries: pl.DataFrame, draws: dict[str, int] | None = None) -> TryRates:
    check_unsealed(tries)
    rows = tries.with_columns(w=pl.Series(row_weights(tries, draws)))

    def rate(which: pl.Expr) -> float:
        r = rows.filter(which)
        return float((r["good"] * r["w"]).sum() / r["w"].sum())

    kick, line = pl.col("kick"), pl.col("extra_point_line")
    lines = rows.filter(kick)["extra_point_line"].unique().sort()
    return TryRates({int(x): rate(kick & (line == x)) for x in lines}, rate(~kick))


def fit(tables: Tables, draws: dict[str, int] | None = None) -> Engine:
    """Fit every part. `draws` says how many times each game was drawn, for a resampled fit;
    leave it out to use each game once."""
    check_unsealed(*tables.all())
    kickoffs = Kickoffs.fit(tables.kickoffs, draws)
    tries = fit_tries(tables.tries, draws)
    return Engine(
        fit_first_down(tables.first_downs, draws),
        kickoffs,
        Overtime(Drives.fit(tables.first_downs, draws), kickoffs, tries),
        tries,
        int(tables.games["season"].max()),
    )


# --- Checking states -----------------------------------------------------------------------------


def _checked(frame: pl.DataFrame) -> Arrays:
    """Arrays for the engine, or `UnknownState` naming the first rule a state breaks."""
    defaults = {k: f.default for k, f in State.__dataclass_fields__.items()}
    given = set(frame.columns)
    needed = ["kind", "season", "quarter", "seconds_left", "score_diff", "favored_by"]
    if missing := [c for c in needed if c not in given]:
        raise UnknownState(f"missing: {', '.join(missing)}")
    if unknown := given - set(defaults):
        raise UnknownState(f"unknown fields: {', '.join(sorted(unknown))}")

    def column(name: str) -> np.ndarray:
        if name not in given:
            default = defaults[name]
            return np.full(frame.height, np.nan if default is None else float(default))
        return frame[name].cast(pl.Float64).fill_null(np.nan).to_numpy().copy()

    s = {c: column(c) for c in defaults if c != "kind"}
    kind = s["kind"] = frame["kind"].fill_null("").to_numpy().astype(object)
    quarter, seconds = s["quarter"], s["seconds_left"]
    extra, first = quarter >= 5, kind == "first_down"
    playoff = s["playoff"] == 1
    period = np.where(
        extra,
        np.where((s["season"] >= 2017) & ~playoff, 600, 900),
        np.where(np.isin(quarter, (1, 3)), 1800, 900),
    )
    diff, number = s["score_diff"], s["possession"]
    rule = np.array(
        [overtime_rule(int(y), bool(p)) if e else "" for y, p, e in
         zip(np.nan_to_num(s["season"]), playoff, extra, strict=True)], object
    )  # fmt: skip
    can_answer = np.array(
        [-d in answers(r) if r else True for d, r in zip(diff, rule, strict=True)]
    )
    level_or_answer = (diff == 0) | ((number == 2) & can_answer)
    whole = (diff == np.rint(diff)) & (quarter == np.rint(quarter))
    in_range = [
        (np.isin(kind, KINDS), "kind must be one of " + ", ".join(KINDS)),
        (
            (s["season"] >= FIRST_SEASON) & (s["season"] <= LAST_SEASON),
            f"season must be {FIRST_SEASON} to {LAST_SEASON}",
        ),
        (whole & (np.abs(diff) <= 99), "score_diff and quarter must be whole numbers"),
        (np.abs(s["favored_by"]) <= 40, "favored_by must be a point spread"),
        (
            (quarter >= 1) & ((quarter <= 5) | playoff),
            "quarter must be 1 to 5, or more in playoffs",
        ),
        ((seconds >= 0) & (seconds <= period), "seconds_left doesn't fit the quarter"),
        (~np.isin(quarter, (1, 3)) | (seconds >= 900), "seconds_left counts down the whole half"),
        (np.isin(s["home"], (0, 0.5, 1)), "home must be 1, 0 or 0.5"),
        (np.isin(s["playoff"], (0, 1)), "playoff must be true or false"),
        (
            np.isin(s["timeouts"], range(4)) & np.isin(s["opponent_timeouts"], range(4)),
            "timeouts must be 0 to 3",
        ),
        (
            ~first | ((s["yards_to_goal"] >= 1) & (s["yards_to_goal"] <= 99)),
            "a first down needs yards_to_goal, 1 to 99",
        ),
        (
            (quarter > 2) | np.isin(s["receives_second_half"], (0, 1)),
            "receives_second_half is needed before halftime",
        ),
        (
            (kind != "regulation_over") | ((quarter == 4) & (seconds == 0)),
            "regulation_over is the fourth quarter with 0 seconds left",
        ),
        (~extra | (number >= 1), "overtime needs the possession number"),
        (~extra | (kind != "free_kick"), "a safety ends overtime, so no free kick follows"),
        (~extra | ~first | level_or_answer, "overtime is already decided at this score"),
        (
            ~(extra & (kind == "kickoff") & (number == 1)) | (diff == 0),
            "overtime starts level",
        ),
        (
            ~(extra & (kind == "kickoff") & (number == 2)) | (diff != 0),
            "a kickoff before the second possession follows a score",
        ),
        (
            ~(extra & (kind == "touchdown"))
            | ((number == 1) & (diff == 6))
            | ((number == 2) & (np.isin(diff - 6, (0, -3, -6, -7, -8))))
            | ((number >= 3) & (diff == 6)),
            "that touchdown can't happen in overtime",
        ),
    ]
    for ok, problem in in_range:
        if not ok.all():
            row = int(np.flatnonzero(~ok)[0])
            raise UnknownState(f"{problem} (row {row}: {frame.row(row, named=True)})")
    s["first_half"] = (quarter <= 2).astype(float)
    s["half_seconds"] = seconds
    s["receives_second_half"] = np.where(
        s["first_half"] == 1, np.nan_to_num(s["receives_second_half"]), 0.0
    )
    return s
