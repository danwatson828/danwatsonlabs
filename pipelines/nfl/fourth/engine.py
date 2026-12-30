"""What going for it, kicking and punting each lead to, and what each is worth.

    model, win = load(), nfl.wp.engine.load()
    model.value(Fourth(season=2025, quarter=4, seconds_left=300, ...), win)

`outcomes` lists every result of one action with its chance and next state. `value` averages win
probability over them. `fit(tables, draws)` refits all three on a resampled set of games, with
the same `draws` as `nfl.wp.engine.fit`.
"""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import polars as pl

from nfl.fourth.data import KICK_YARDS, Tables
from nfl.fourth.field_goal import LONGEST, FieldGoal
from nfl.fourth.go import Go
from nfl.fourth.punt import Punt
from nfl.fourth.states import STATE_FIELDS, Fourth, checked, next_states, table
from nfl.wp.data import check_unsealed
from nfl.wp.engine import Engine

__all__ = ["ACTIONS", "MODEL", "Fourth", "FourthDown", "fit", "load"]

MODEL = Path(__file__).parents[3] / "data" / "nfl" / "fourth-down.json"
ACTIONS = ("go", "field_goal", "punt")
States = Fourth | list[Fourth] | pl.DataFrame
# One result, as the models list them. The last three are zero unless given.
FIELDS = ("row", "outcome", "result", "chance", "spot", "seconds", "timeouts",
          "opponent_timeouts", "regained")  # fmt: skip
# Near the end of a half one second can settle a game, so there a play that stops the clock takes
# every length real ones have taken, by how often. Earlier the usual length is enough. With less
# left than the longest play, teams pick one to fit the clock, so those keep the usual length too.
LENGTHS_FROM, LENGTHS_TO = 200, 15


@dataclass
class FourthDown:
    go: Go
    field_goal: FieldGoal
    punt: Punt
    trained_through: int

    def success(self, states: States, action: str) -> np.ndarray:
        """The chance of a conversion or a made kick. Punts have no such number."""
        return {"go": self.go, "field_goal": self.field_goal}[action].success(checked(states))

    def outcomes(self, states: States, action: str, lengths: bool = False) -> pl.DataFrame:
        """Every result: `row` (which state), `outcome`, `chance`, whether the next state is seen
        from this team's side (`mine`), and that state. A kick that isn't legal has no rows.
        `lengths` lists a result once for each time the play could take, late in a half."""
        s = checked(states)
        model = getattr(self, action)
        rows = [r + (0,) * (len(FIELDS) - len(r)) for r in model.outcomes(s)]
        if lengths:
            left = s["seconds_left"]
            late = (left <= LENGTHS_FROM) & (left > LENGTHS_TO) & (s["quarter"] <= 4)
            rows = [
                (*r[:3], r[3] * share, r[4], seconds, *r[6:])
                for r in rows
                for seconds, share in ((late[r[0]] and model.lengths(r[2])) or [(r[5], 1)])
            ]
        rows = [r for r in rows if r[3] > 0]
        how = {
            name: np.array(column, object if name in ("outcome", "result") else float)
            for name, column in zip(
                FIELDS, zip(*rows, strict=True) if rows else [[]] * len(FIELDS), strict=True
            )
        }
        row = how["row"].astype(int)
        after = table(next_states(s, row, how))
        return after.select(
            pl.Series("row", row),
            pl.Series("outcome", how["outcome"].tolist(), pl.String),
            pl.Series("chance", how["chance"]),
            "mine",
            *STATE_FIELDS,
        )

    def value(self, states: States, win: Engine) -> pl.DataFrame:
        """For each state and action: is it legal, its chance of success, and the chance of
        winning if the team picks it."""
        s = checked(states)
        n = len(s["yards_to_goal"])
        parts = []
        for action in ACTIONS:
            legal = np.ones(n, bool)
            if action == "field_goal":
                legal = s["yards_to_goal"] + KICK_YARDS <= LONGEST
            out, worth = self.outcomes(states, action, True), np.full(n, np.nan)
            if out.height:
                p = win.win_probability(out.select(STATE_FIELDS))
                p = np.where(out["mine"].to_numpy(), p, 1 - p)
                total = np.bincount(out["row"].to_numpy(), out["chance"].to_numpy() * p, n)
                worth = np.where(legal, total, np.nan)
            rate = np.full(n, np.nan)
            if action != "punt":
                rate = np.where(legal, getattr(self, action).success(s), np.nan)
            columns = {"row": np.arange(n), "legal": legal, "success": rate, "value": worth}
            parts.append(pl.DataFrame(columns).with_columns(action=pl.lit(action)))
        return pl.concat(parts).with_columns(pl.col("success", "value").fill_nan(None))

    def save(self, path: Path = MODEL) -> None:
        body = {"trained_through": self.trained_through}
        body |= {a: getattr(self, a).to_dict() for a in ACTIONS}
        path.write_text(json.dumps(body, separators=(",", ":")) + "\n")


def load(path: Path = MODEL) -> FourthDown:
    d = json.loads(path.read_text())
    return FourthDown(
        Go.from_dict(d["go"]), FieldGoal.from_dict(d["field_goal"]), Punt.from_dict(d["punt"]),
        d["trained_through"],
    )  # fmt: skip


def fit(tables: Tables, draws: dict[str, int] | None = None) -> FourthDown:
    """Fit all three. `draws` says how many times each game was drawn, for a resampled fit; leave
    it out to use each game once."""
    check_unsealed(*tables.all())
    return FourthDown(
        Go.fit(tables.goes, draws),
        FieldGoal.fit(tables.field_goals, draws),
        Punt.fit(tables.punts, draws),
        int(max(t["season"].max() for t in tables.all())),
    )
