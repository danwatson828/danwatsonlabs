"""The state before a fourth down, and the state each result leads to.

Only rules live here: score, possession, clock, timeouts, the end of a half and overtime. The
next states are ones `nfl.wp.engine` can value.
"""

from dataclasses import asdict, dataclass

import numpy as np
import polars as pl

from nfl.wp.engine import State, UnknownState, _checked

STATE_FIELDS = list(State.__dataclass_fields__)
ROOFS = ("outdoors", "dome", "closed", "open")
Arrays = dict[str, np.ndarray]

# Result: who has the say next, what happens next, and points scored by that team.
RESULTS = {
    "first_down": (True, "first_down", 0),
    "turnover": (False, "first_down", 0),
    "touchdown": (True, "touchdown", 6),
    "return_touchdown": (False, "touchdown", 6),
    "field_goal": (False, "kickoff", -3),
    "safety": (False, "free_kick", 2),
}


@dataclass(frozen=True)
class Fourth:
    """A fourth down, from the side of the team with the ball. Fields shared with
    `nfl.wp.engine.State` mean the same thing."""

    season: int
    quarter: int
    seconds_left: float  # in the half, or in the overtime period
    score_diff: int
    favored_by: float
    yards_to_goal: float
    yards_to_go: float
    total: float = 44.0  # points expected in the game, both teams, before it started
    roof: str = "outdoors"
    playoff: bool = False
    home: float = 0.5
    timeouts: int = 3
    opponent_timeouts: int = 3
    receives_second_half: bool | None = None
    possession: int | None = None  # overtime only


def as_frame(states: "Fourth | list[Fourth] | pl.DataFrame") -> pl.DataFrame:
    if isinstance(states, pl.DataFrame):
        return states
    rows = states if isinstance(states, list) else [states]
    return pl.DataFrame([asdict(r) for r in rows], infer_schema_length=None)


def checked(states: "Fourth | list[Fourth] | pl.DataFrame") -> Arrays:
    """Arrays with every field filled in, or `UnknownState`."""
    frame = as_frame(states)
    fields = Fourth.__dataclass_fields__
    needed = [k for k in list(fields)[:7] if k not in frame.columns]
    if needed:
        raise UnknownState(f"missing: {', '.join(needed)}")
    if unknown := set(frame.columns) - set(fields):
        raise UnknownState(f"unknown fields: {', '.join(sorted(unknown))}")
    own = ("yards_to_go", "total", "roof")
    # A fourth down has to be a state a first down could be in, apart from the distance.
    shared = frame.select(c for c in frame.columns if c not in own)
    s = _checked(shared.with_columns(kind=pl.lit("first_down")))
    n = frame.height

    def numbers(name: str) -> np.ndarray:
        if name not in frame.columns:
            default = fields[name].default
            return np.full(n, np.nan if default is None else default)
        return frame[name].cast(pl.Float64).fill_null(np.nan).to_numpy()

    s |= {k: numbers(k) for k in ("yards_to_go", "total")}
    s["roof"] = frame["roof"].to_numpy() if "roof" in frame.columns else np.full(n, "outdoors")
    for ok, problem in [
        (
            (s["yards_to_go"] >= 1) & (s["yards_to_go"] <= s["yards_to_goal"]),
            "yards_to_go must be at least 1 and no farther than the goal line",
        ),
        ((s["total"] >= 20) & (s["total"] <= 80), "total must be a game's expected points"),
        (np.isin(s["roof"], ROOFS), "roof must be one of " + ", ".join(ROOFS)),
    ]:
        if not ok.all():
            raise UnknownState(f"{problem} (row {int(np.flatnonzero(~ok)[0])})")
    return s


def next_states(s: Arrays, row: np.ndarray, how: Arrays) -> Arrays:
    """The state after each result. `row` says which fourth down each result belongs to.

    `how` holds, for each: `result`, `spot` (yards to goal for whoever has the ball), `seconds`
    used, and the timeouts each side spent."""
    now = {k: s[k][row] for k in STATE_FIELDS if k != "kind"}
    result = how["result"]
    mine = np.array([RESULTS[r][0] for r in result], bool)
    kind = np.array([RESULTS[r][1] for r in result], object)
    points = np.array([RESULTS[r][2] for r in result], float)
    left = np.maximum(now["seconds_left"] - how["seconds"], 0)
    quarter = now["quarter"] + (np.isin(now["quarter"], (1, 3)) & (left < 900))
    used = np.maximum(now["timeouts"] - how["timeouts"], 0)
    theirs = np.maximum(now["opponent_timeouts"] - how["opponent_timeouts"], 0)
    second_half = now["receives_second_half"]
    diff, number = now["score_diff"], now["possession"]

    overtime = quarter >= 5
    kept = overtime & (kind == "first_down") & mine
    # A muffed punt gives the ball back after the other team has had its possession.
    muffed = kept & how["regained"].astype(bool) & (diff == 0)
    after = np.where(muffed, number + 2, np.where(kept | (kind == "touchdown"), number, number + 1))
    # Failing on the drive that had to answer ends the game, and so does any defensive score.
    over = overtime & ~mine & (kind != "kickoff") & ((diff < 0) | (kind != "first_down"))
    side = np.where(mine, 1, -1)
    out = {
        **now,
        "kind": np.where(over, "kickoff", kind),
        "mine": mine,
        "quarter": quarter,
        "seconds_left": left,
        "score_diff": side * diff + points,
        "favored_by": side * now["favored_by"],
        "home": np.where(mine, now["home"], 1 - now["home"]),
        "timeouts": np.where(mine, used, theirs),
        "opponent_timeouts": np.where(mine, theirs, used),
        # Only the first half has a second-half kickoff to come.
        "receives_second_half": np.where(
            quarter > 2, np.nan, np.where(mine, second_half, 1 - second_half)
        ),
        "possession": np.where(over, 3, after),
        "yards_to_goal": np.where(
            (kind == "first_down") & ~over, np.clip(how["spot"], 1, 99), np.nan
        ),
    }
    return out


def table(columns: Arrays) -> pl.DataFrame:
    """Next states in the types the win probability engine takes."""
    whole = ("season", "quarter", "score_diff", "timeouts", "opponent_timeouts", "possession")
    types = dict.fromkeys(whole, pl.Int64)
    types |= {"playoff": pl.Boolean, "receives_second_half": pl.Boolean, "kind": pl.String}
    frame = pl.DataFrame({k: v.tolist() if v.dtype == object else v for k, v in columns.items()})
    return frame.with_columns(
        (pl.col(c).fill_nan(None) if frame.schema[c].is_float() else pl.col(c)).cast(
            types.get(c, frame.schema[c])
        )
        for c in frame.columns
    )


def after(
    state: Fourth, result: str, spot: float = np.nan, seconds: float = 0, timeouts: int = 0,
    opponent_timeouts: int = 0, regained: bool = False,
) -> dict:  # fmt: skip
    """One result, one next state. For reading and testing the rules."""
    how = {
        "result": np.array([result], object), "spot": np.array([float(spot)]),
        "seconds": np.array([float(seconds)]), "timeouts": np.array([timeouts]),
        "opponent_timeouts": np.array([opponent_timeouts]), "regained": np.array([regained]),
    }  # fmt: skip
    return table(next_states(checked(state), np.zeros(1, int), how)).row(0, named=True)
