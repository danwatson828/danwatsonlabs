"""Football where the true odds are known, for testing the ranges (methodology, section 4).

Real results never reveal the true chance of winning. Here they do: games are played snap by snap
from fixed chances, on the real schedule, and written down as the same tables the real plays give.
Fit the models on those tables and their answers can be compared with the truth, which comes from
playing the same situation out many times.

The chances come from the shipped models and from the plays behind `nfl.early`, so scores, fourth
downs and kickoffs look like the real thing. Not everything matches: teams don't adapt during a
game, and a team's strength is only its point spread. What matters here is that the truth is
known, that every play in a game shares one winner, and that the fitted models aren't handed the
exact form of the truth.
"""

import json
from dataclasses import dataclass

import numpy as np
import polars as pl

from nfl import early
from nfl.eras import era_columns
from nfl.fourth import engine as fourth
from nfl.fourth.data import Tables as FourthTables
from nfl.fourth.go import FIELD, desperate, pace, survival
from nfl.fourth.punt import CLOSEST, FARTHEST
from nfl.wp import engine as wp
from nfl.wp.data import Tables
from nfl.wp.first_down import can_kneel_out
from nfl.wp.kickoff import (
    KICKING_TD,
    LEAD_BINS,
    ONSIDE_RULES,
    ONSIDE_SECONDS,
    RECOVERED,
    RESULTS,
    TIME_BINS,
    kickoff_era,
)

STRENGTH = (
    0.0115  # how far a point of spread tilts each play. Set so favorites win as often as real
)
TILTS = np.arange(-20, 21)  # point spreads the tilted tables are worked out for
KICK, FREE, SNAP, TRY, DONE = range(5)
RULES = ["any_score", "fg_answer", "both_possess"]
GO, FIELD_GOAL, PUNT = range(3)
RUN, PASS = 0, 1
WARNING, STOPPED = 120, 6
LONGEST_KICK = 52  # yards to goal
ROOFS = ["outdoors", "dome", "closed", "open"]
POLICY_SEASONS = (2010, 2023)
TO_GO = [1, 2, 4, 6, 10]  # fourth-down policy buckets, by upper edge
SPOTS = [5, 10, 20, 30, 35, 40, 45, 50, 60, 70, 80]
MAX_DRIVES = 80


def _padded(chances: list[np.ndarray]) -> np.ndarray:
    """Lists of chances as rows that add up to 1, cumulative, for drawing from."""
    width = max(map(len, chances))
    out = np.ones((len(chances), width))
    for i, c in enumerate(chances):
        out[i, : len(c)] = np.cumsum(c) / np.sum(c)
        out[i, len(c) - 1 :] = 1
    return out


def _pad(values: list[np.ndarray], width: int) -> np.ndarray:
    return np.array([np.pad(v, (0, width - len(v)), mode="edge") for v in values], float)


def _pick(rng: np.random.Generator, cumulative: np.ndarray) -> np.ndarray:
    """One draw per row of cumulative chances."""
    return (rng.random(len(cumulative))[:, None] >= cumulative[:, :-1]).sum(1)


def situation(quarter, diff, seconds) -> np.ndarray:
    """What a fourth-down choice depends on besides the spot: score and time."""
    late, last = (quarter == 4) & (seconds <= 600), seconds <= 150
    return np.select(
        [
            (quarter == 2) & (seconds <= 60),
            late & (diff > 0),
            late & (diff == 0),
            late & (diff >= -3) & last,
            late & (diff >= -3),
            late & (diff >= -8) & last,
            late & (diff >= -8),
            late & last,
            late,
        ],
        range(1, 10),
        0,
    )


@dataclass
class World:
    """Every chance the simulator draws from. These are the truth."""

    plays: np.ndarray  # tilt x call x down x distance x zone x result, cumulative
    gain: np.ndarray
    flag: float
    lost: list[float]
    returned: list[float]
    seconds: np.ndarray  # pace x (run, pass, incomplete)
    passes: np.ndarray
    converts: np.ndarray  # log-odds: distance x room x desperate
    spread_slope: float
    total_slope: float
    past: np.ndarray  # distance group x room x yards past the line, still going
    fail_net: np.ndarray
    fail_chance: np.ndarray
    go: object
    made: np.ndarray  # season x yards to goal x roof
    kick: object
    punt_spots: np.ndarray
    punt_chance: np.ndarray
    punt: object
    kicks: list[tuple[np.ndarray, ...]]  # by era, then onside by rules, then free kicks
    onside_rate: np.ndarray
    tries: object
    policy: np.ndarray  # situation x to go x spot x choice

    @classmethod
    def shipped(cls) -> "World":
        w, f = wp.load(), fourth.load()
        e = json.loads(early.MODEL.read_text())
        gain = np.array(e["gain"])
        good = np.r_[-1.5, 1.5, -0.5, 0.5, np.clip(gain, -10, 20) / 10]
        chance = np.array(e["chance"], float)
        tilted = chance * np.exp(STRENGTH * TILTS[:, None, None, None, None, None] * good)
        plays = np.cumsum(tilted / tilted.sum(-1, keepdims=True), -1)

        def log_odds(**change) -> np.ndarray:
            to_go, room, flag = np.meshgrid(
                np.arange(1.0, 31), np.arange(0.0, 41), [0.0, 1.0], indexing="ij"
            )
            n = to_go.size
            s = {
                "yards_to_go": to_go.ravel(), "yards_to_goal": (to_go + room).ravel(),
                "desperate": flag.ravel(), "fourth": np.ones(n), "favored_by": np.zeros(n),
                "total": np.full(n, 45.0), "score_diff": np.zeros(n),
                "half_seconds": np.full(n, 900.0),
            }  # fmt: skip
            p = f.go.convert.predict(s | {k: np.full(n, v) for k, v in change.items()})
            return np.log(p / (1 - p)).reshape(to_go.shape)

        base = log_odds()
        groups = np.array([1, 2, 4, 6, 10, 15, 20])
        g, r = (x.ravel() for x in np.meshgrid(groups, np.arange(1, FIELD + 1), indexing="ij"))
        past = survival(f.go.gain, g, r)[:, :FIELD].reshape(len(groups), FIELD, FIELD)

        y, line, roof = np.meshgrid(
            np.arange(1999.0, 2026), np.arange(1.0, LONGEST_KICK + 1), ROOFS, indexing="ij"
        )
        made = f.field_goal.success(
            {"season": y.ravel(), "yards_to_goal": line.ravel(), "roof": roof.ravel()}
        ).reshape(y.shape)

        spreads = [
            *(w.kickoffs.era(y) for y in (1999, 2011, 2016, 2024, 2025)),
            w.kickoffs.onside_kick(1999), w.kickoffs.onside_kick(ONSIDE_RULES),
            w.kickoffs.free_kick,
        ]  # fmt: skip
        nets, chances = f.go.failures.net, f.go.failures.chance
        punts = _padded(f.punt.chance)
        return cls(
            plays, gain, e["flag"], e["lost"], e["returned"], np.array(e["seconds"]),
            np.array(e["passes"]), base,
            float(np.mean(log_odds(favored_by=5.0) - base)) / 5,
            float(np.mean(log_odds(total=50.0) - base)) / 5,
            past, _pad(nets, max(map(len, nets))), _padded(chances), f.go, made, f.field_goal,
            _pad(f.punt.spots, punts.shape[1]), punts, f.punt,
            [(s.result, s.start, s.seconds, np.cumsum(s.chance)) for s in spreads],
            w.kickoffs.onside_rate, w.tries, fit_policy(),
        )  # fmt: skip


def fit_policy() -> np.ndarray:
    """How often teams went, kicked and punted, by situation, distance and spot."""
    path = wp.MODEL.parent / "decisions.parquet"
    d = pl.read_parquet(path).filter(
        (pl.col("decision_type") == "fourth_down")
        & pl.col("season").is_between(*POLICY_SEASONS)
        & (pl.col("quarter") <= 4)
    )
    diff = (d["team_score"] - d["opponent_score"]).to_numpy()
    where = (
        situation(d["quarter"].to_numpy(), diff, d["half_seconds_left"].to_numpy()),
        np.searchsorted(TO_GO, d["yards_to_go"].to_numpy()),
        np.searchsorted(SPOTS, d["yards_to_goal"].to_numpy()),
        d["choice"].replace_strict({"go": 0, "field_goal": 1, "punt": 2}).to_numpy(),
    )
    n = np.zeros((10, len(TO_GO) + 1, len(SPOTS) + 1, 3))
    np.add.at(n, where, 1)
    anywhere = n.sum(0, keepdims=True) + 0.01
    by_time = n.sum(1, keepdims=True) + 3 * anywhere / anywhere.sum(-1, keepdims=True)
    by_time /= by_time.sum(-1, keepdims=True)
    share = n + 5 * by_time
    return share / share.sum(-1, keepdims=True)


# --- Playing -------------------------------------------------------------------------------------


class Games:
    """Many games at once, one play per game per step. Side 0 is home."""

    def __init__(self, world: World, setup: dict[str, np.ndarray], rng: np.random.Generator):
        self.world, self.rng, n = world, rng, len(setup["favored"])
        self.setup = {
            "season": 2025, "total": 45.0, "roof": 0, "home": 1.0, "playoff": False, **setup,
        }  # fmt: skip
        s = self.setup = {k: np.broadcast_to(v, n).copy() for k, v in self.setup.items()}
        season, playoff = s["season"], s["playoff"]
        eras = {1999: 0, 2011: 1, 2016: 2, 2024: 3, 2025: 4}
        first = {y: eras[kickoff_era(y)] for y in np.unique(season).tolist()}
        self.era = np.array([first[y] for y in season.tolist()])
        rule = np.where(season >= 2025, 2, np.where(season >= 2012, 1, 0))
        late_rule = np.where(season >= 2022, 2, np.where(season >= 2010, 1, 0))
        self.rule = np.where(playoff, late_rule, rule)
        self.extra = np.where((season >= 2017) & ~playoff, 600.0, 900.0)
        self.one = np.where(season >= 2015, world.tries.kick(2025), world.tries.kick(2000))
        self.tilt = np.clip(np.rint(s["favored"]), -20, 20).astype(int)
        self.game = np.arange(n)
        # Before the opening kickoff. `ball` is the team about to receive, or with the ball.
        self.phase = np.full(n, KICK)
        self.half, self.left = np.zeros(n, int), np.full(n, 1800.0)
        self.score, self.timeouts = np.zeros((n, 2), int), np.full((n, 2), 3)
        self.second = rng.integers(0, 2, n)  # who receives the second-half kickoff
        self.ball = 1 - self.second
        self.down, self.to_go, self.line = (np.ones(n, int), np.full(n, 10), np.full(n, 70))
        self.possession = np.zeros(n, int)
        self.drive = np.full(n, -1)
        self.won = np.full(n, np.nan)  # for the home side
        self.log: dict[str, list[dict]] | None = None
        self.forced: np.ndarray | None = None
        # Teams hurry and kick in overtime as they do late in a tied or losing fourth quarter. Off
        # when whole seasons are played, so the histories behind the regulation test stay the same.
        self.urgent_overtime = False

    def play(self) -> np.ndarray:
        """Play every game out. The result for side 0: 1, 0, or 0.5 for a tie."""
        while (self.phase != DONE).any():
            self.step()
        return self.won

    def record(self, table: str, i: np.ndarray, **columns: np.ndarray) -> None:
        if self.log is None or not len(i):
            return
        side = self.ball[i] if "side" not in columns else columns.pop("side")
        regulation = self.half[i] < 2
        sign = np.where(side == 0, 1, -1)
        home = self.setup["home"][i]
        row = {
            "game": i, "side": side, "half_seconds": self.left[i].copy(), "qtr": self.quarter(i),
            "first_half": self.half[i] == 0,
            "score_diff": (sign * (self.score[i, 0] - self.score[i, 1])).astype(float),
            "timeouts": self.timeouts[i, side].astype(float),
            "opponent_timeouts": self.timeouts[i, 1 - side].astype(float),
            "favored_by": sign * self.setup["favored"][i],
            "home": np.where(home == 0.5, 0.5, np.where(side == 0, home, 1 - home)),
            "receives_second_half": ((self.half[i] == 0) & (self.second[i] == side)) * 1.0,
            **columns,
        }  # fmt: skip
        self.log.setdefault(table, []).append({k: v[regulation] for k, v in row.items()})

    def quarter(self, i: np.ndarray) -> np.ndarray:
        half, left = self.half[i], self.left[i]
        return np.where(half == 2, 5, 2 * half + np.where(left > 900, 1, 2))

    def diff(self, i: np.ndarray) -> np.ndarray:
        side = self.ball[i]
        return self.score[i, side] - self.score[i, 1 - side]

    # --- One play ------------------------------------------------------------

    def step(self) -> None:
        phase = self.phase.copy()
        self.kick_off(np.flatnonzero((phase == KICK) | (phase == FREE)))
        self.snap(np.flatnonzero(phase == SNAP))
        self.after_touchdown(np.flatnonzero(phase == TRY))
        # A half ends once its last play, and the try that may follow it, are over.
        self.half_over(np.flatnonzero((self.left <= 0) & np.isin(self.phase, (KICK, FREE, SNAP))))

    def finish(self, i: np.ndarray) -> None:
        self.phase[i] = DONE
        self.won[i] = (np.sign(self.score[i, 0] - self.score[i, 1]) + 1) / 2

    def half_over(self, i: np.ndarray) -> None:
        self.end_drive(i, "no_score", clean=False)
        half, level = self.half[i], self.score[i, 0] == self.score[i, 1]
        first = i[half == 0]
        self.half[first], self.left[first], self.phase[first] = 1, 1800.0, KICK
        self.timeouts[first], self.ball[first] = 3, self.second[first]
        extra = i[(half == 1) & level]
        self.half[extra], self.left[extra] = 2, self.extra[extra]
        self.phase[extra], self.timeouts[extra], self.possession[extra] = KICK, 2, 0
        self.ball[extra] = self.rng.integers(0, 2, len(extra))
        on = (half == 2) & level & self.setup["playoff"][i]
        self.left[i[on]] = 900.0
        self.finish(i[((half == 1) & ~level) | ((half == 2) & ~on)])

    def new_series(self, i: np.ndarray, line: np.ndarray) -> None:
        self.line[i] = np.clip(np.rint(line), 1, 99)
        self.down[i], self.to_go[i], self.phase[i] = 1, np.minimum(10, self.line[i]), SNAP

    def new_drive(self, i: np.ndarray, side: np.ndarray, line: np.ndarray) -> None:
        """A new team has the ball."""
        self.ball[i] = side
        self.new_series(i, line)
        self.possession[i] += self.half[i] == 2
        # An overtime that is settled by the time the ball changes hands is over.
        settled = (self.half[i] == 2) & (self.score[i, 0] != self.score[i, 1])
        self.finish(i[settled & (self.possession[i] > 2)])
        if self.log is None:
            return
        last = self.drive[i]
        clean = (last >= 0) & self.drive_clean[i, np.maximum(last, 0)]
        self.drive_next[i[clean], last[clean]] = self.line[i[clean]]
        self.drive[i] = last + 1

    def end_drive(self, i: np.ndarray, outcome: str, clean: bool = True) -> None:
        if self.log is None or not len(i):
            return
        i = i[self.drive[i] >= 0]
        i = i[self.drive_outcome[i, self.drive[i]] == ""]
        self.drive_outcome[i, self.drive[i]] = outcome
        self.drive_ends[i, self.drive[i]] = self.left[i] if clean else np.nan
        self.drive_clean[i, self.drive[i]] = clean

    def scored(self, i: np.ndarray, side: np.ndarray, points: int) -> None:
        self.score[i, side] += points

    def overtime_score(self, i: np.ndarray, touchdown: bool, offense: np.ndarray) -> np.ndarray:
        """Which overtime games this score ends."""
        n, rule = self.possession[i], self.rule[i]
        side = self.ball[i]
        ahead = self.score[i, side] != self.score[i, 1 - side]
        answer = (n == 1) & offense & ((rule == 2) | ((rule == 1) & (not touchdown)))
        return (self.half[i] == 2) & ahead & ~answer

    # --- Kicks ---------------------------------------------------------------

    def kick_off(self, i: np.ndarray) -> None:
        if not len(i):
            return
        w, rng, side = self.world, self.rng, self.ball[i]
        lead, left = self.diff(i), self.left[i]
        free = self.phase[i] == FREE
        late = (self.half[i] == 1) & (lead > 0) & (left <= ONSIDE_SECONDS) & ~free
        at = np.searchsorted(LEAD_BINS, lead), np.searchsorted(TIME_BINS, np.minimum(left, 600))
        onside = late & (rng.random(len(i)) < w.onside_rate[at])
        if self.forced is not None:
            onside = np.where(self.forced[i] >= 0, self.forced[i] == 1, onside)
            self.forced[i] = -1
        which = np.where(
            free, 7, np.where(onside, np.where(self.setup["season"][i] >= 2018, 6, 5), self.era[i])
        )
        result, start, took = (np.zeros(len(i)) for _ in range(3))
        u = rng.random(len(i))
        for k in np.unique(which):
            here = which == k
            results, starts, seconds, chance = w.kicks[k]
            j = np.minimum(np.searchsorted(chance, u[here], side="right"), len(results) - 1)
            result[here], start[here], took[here] = results[j], starts[j], seconds[j]
        self.record(
            "kickoffs", i, onside=onside, free_kick=free, result=result.astype(int),
            start=np.where(result <= RECOVERED, np.rint(start), np.nan),
            seconds=np.minimum(np.rint(took), left),
        )  # fmt: skip
        self.left[i] = np.maximum(left - np.rint(took), 0)
        home = np.where(np.isin(result, (RECOVERED, KICKING_TD)), 1 - side, side)
        placed = result <= RECOVERED
        self.new_drive(i[placed], home[placed], start[placed])
        back = i[~placed]
        self.new_drive(back, home[~placed], np.full(len(back), 50.0))
        self.touchdown(back[self.phase[back] != DONE], result[~placed][self.phase[back] != DONE])

    def touchdown(self, i: np.ndarray, _: object = None, defense: bool = False) -> None:
        """The team with the ball, or the defense, takes it in."""
        self.end_drive(i, "opponent_score" if defense else "touchdown")
        if defense:
            self.ball[i] = 1 - self.ball[i]
        self.scored(i, self.ball[i], 6)
        over = self.overtime_score(i, True, np.full(len(i), not defense))
        over |= (self.half[i] == 2) & (self.possession[i] == 2) & (self.diff(i) > 0)
        self.finish(i[over])
        self.phase[i[~over]] = TRY

    def after_touchdown(self, i: np.ndarray) -> None:
        if not len(i):
            return
        w, rng = self.world, self.rng
        diff, late = self.diff(i), (self.half[i] == 1) & (self.left[i] <= 900)
        two = np.where(late, np.isin(diff, (-10, -5, -2, 1, 5, 12)), rng.random(len(i)) < 0.04)
        two |= (self.half[i] == 2) & (diff == -2)
        if self.forced is not None:
            two = np.where(self.forced[i] >= 0, self.forced[i] == 1, two)
            self.forced[i] = -1
        good = rng.random(len(i)) < np.where(two, w.tries.two_point, self.one[i])
        self.record("tries", i, kick=~two, good=good)
        self.scored(i, self.ball[i], np.where(two, 2, 1) * good)
        self.ball[i], self.phase[i] = 1 - self.ball[i], KICK
        done = (self.half[i] == 2) & (self.possession[i] >= 2)
        self.finish(i[done & (self.score[i, 0] != self.score[i, 1])])

    # --- From scrimmage ------------------------------------------------------

    def snap(self, i: np.ndarray) -> None:
        if not len(i):
            return
        started = i[self.down[i] == 1]
        if self.log is not None and len(started):
            standard = started[self.to_go[started] == np.minimum(10, self.line[started])]
            self.record(
                "first_downs", standard, yards_to_goal=self.line[standard].astype(float),
                drive=self.drive[standard].copy(),
            )  # fmt: skip
        # A lead that kneeling protects is a win.
        side = self.ball[started]
        kneel = started[(self.half[started] == 1) & can_kneel_out({
            "first_half": np.zeros(len(started)), "half_seconds": self.left[started],
            "score_diff": self.diff(started), "yards_to_goal": self.line[started],
            "opponent_timeouts": self.timeouts[started, 1 - side],
        })]  # fmt: skip
        self.finish(kneel)
        i = i[self.phase[i] == SNAP]

        down, diff, left = self.down[i], self.diff(i), self.left[i]
        # The half is about to end: take the points if they're in range and worth something.
        now = (left <= 8) & (self.line[i] <= 40) & (down < 4)
        now &= (self.half[i] == 0) | ((diff <= 0) & (diff >= -3))
        choice = np.full(len(i), -1)
        if self.forced is not None:
            choice, self.forced[i] = self.forced[i].copy(), -1
        fourth = down == 4
        free = i[fourth & (choice < 0)]
        if len(free):
            d = self.diff(free)
            quarter, left_ = self.quarter(free), self.left[free]
            if self.urgent_overtime:
                sudden = (quarter == 5) & (self.possession[free] > 1)
                quarter, left_ = np.where(sudden, 4, quarter), np.minimum(left_, 600)
            at = (
                situation(quarter, d, left_),
                np.searchsorted(TO_GO, self.to_go[free]),
                np.searchsorted(SPOTS, self.line[free]),
            )
            pick = _pick(self.rng, np.cumsum(self.world.policy[at], -1))
            pick[(pick == FIELD_GOAL) & (self.line[free] > LONGEST_KICK)] = PUNT
            # Nobody punts away the last chance, in overtime or out of it.
            lost = (self.half[free] == 2) & (d < 0)
            pick[lost & ~((d >= -3) & (self.line[free] <= 40))] = GO
            pick[lost & (d >= -3) & (self.line[free] <= 40)] = FIELD_GOAL
            choice[fourth & (choice < 0)] = pick
        self.field_goal(i[(fourth & (choice == FIELD_GOAL)) | (now & ~fourth)])
        self.punt(i[fourth & (choice == PUNT)])
        self.go(i[fourth & (choice == GO)])
        self.early(i[~fourth & ~now])

    def pace(self, i: np.ndarray) -> np.ndarray:
        calm = 4 if self.urgent_overtime else 3
        quarter = np.where(self.half[i] == 2, calm, self.quarter(i))
        return pace(quarter, self.diff(i), self.left[i], self.timeouts[i, self.ball[i]])

    def clock(self, i: np.ndarray, typical: np.ndarray, stopped: np.ndarray):
        """Seconds until the next snap, and who spent a timeout. Teams save them until late."""
        rng, side, left = self.rng, self.ball[i], self.left[i]
        at, late = self.pace(i), left <= WARNING
        took = typical + rng.uniform(-1, 1, len(i)) * np.where(stopped, 2, 8)
        took = np.where((left > WARNING) & (left - took < WARNING),
                        np.maximum(left - WARNING, STOPPED), took)  # fmt: skip
        own = self.timeouts[i, side] > 0
        theirs = self.timeouts[i, 1 - side] > 0
        u, v = rng.random((2, len(i)))
        own &= ~stopped & (u < np.where(late & np.isin(at, (3, 5)), 0.3, 0.008))
        theirs &= ~stopped & ~own & (v < np.where((at == 7) & (left <= 180), 0.9, 0.006))
        took = np.where(own | theirs, STOPPED, took)
        return np.clip(np.rint(took), 3, 45), own, theirs

    def spend(self, i, seconds, own, theirs) -> None:
        side = self.ball[i]
        self.timeouts[i, side] -= own
        self.timeouts[i, 1 - side] -= theirs
        self.left[i] = np.maximum(self.left[i] - seconds, 0)

    def early(self, i: np.ndarray) -> None:
        if not len(i):
            return
        w, rng = self.world, self.rng
        down, to_go, line = self.down[i], self.to_go[i], self.line[i]
        distance, zone = (np.searchsorted(b, x) for b, x in
                          ((early.DISTANCES, to_go), (early.ZONES, line)))  # fmt: skip
        at = self.pace(i)
        call = (rng.random(len(i)) < w.passes[at, down - 1, distance]).astype(int)
        tilt = np.where(self.ball[i] == 0, self.tilt[i], -self.tilt[i]) + 20
        result = _pick(rng, w.plays[tilt, call, down - 1, distance, zone])
        yards = result - len(early.KINDS)
        gain = np.where(yards >= 0, w.gain[np.maximum(yards, 0)], 0.0)
        gain = np.rint(gain + rng.uniform(-0.5, 0.5, len(i)))
        spot = line - gain

        lost, incomplete, flag = result == 0, result == 2, result == 3
        scores = (result == 1) | ((yards >= 0) & (spot <= 0) & (zone == len(early.ZONES)))
        safety = (yards >= 0) & (spot >= 100)
        spot = np.clip(spot, 1, 99)
        moves = (flag | (yards >= 0)) & ~scores & ~safety
        first = flag | (moves & (gain >= to_go))
        spot = np.where(flag, np.clip(line - w.flag, 1, 99), spot)
        spot = np.where(first & ~flag, np.minimum(spot, np.maximum(line - to_go, 1)), spot)
        back = lost & (rng.random(len(i)) < np.array(w.returned)[call])
        taken = 100 - (line - np.array(w.lost)[call])
        taken = np.where(taken >= 100, 80, np.maximum(taken, 1))

        typical = np.where(incomplete, w.seconds[at, 2], w.seconds[at, call])
        seconds, own, theirs = self.clock(i, typical, incomplete)
        quick = scores | safety | lost
        seconds = np.where(quick, STOPPED, seconds)
        own, theirs = own & ~quick, theirs & ~quick
        third = down == 3
        if third.any():
            keep = ~quick
            j = i[third]
            self.record(
                "goes", j,
                **self.attempt(j, first | scores, line - spot, seconds, own, theirs, third),
                next_spot=np.where(keep, spot, np.where(lost & ~back, taken, np.nan))[third],
                kept=np.where(keep, 1, np.where(lost & ~back, 0, -1))[third],
                touchdown=np.where(scores, 1, np.where(back, 2, 0))[third],
                safety=safety[third], flagged=flag[third],
            )  # fmt: skip
        self.spend(i, seconds, own, theirs)

        go_on = (moves & ~first) | incomplete
        j = i[go_on]
        self.line[j] = np.where(incomplete, line, spot)[go_on]
        self.to_go[j] = np.clip(to_go - (line - self.line[i]), 1, self.line[i])[go_on]
        self.down[j] += 1
        self.new_series(i[first], spot[first])
        self.touchdown(i[scores])
        self.touchdown(i[back], defense=True)
        self.turnover(i[lost & ~back], taken[lost & ~back])
        self.safety(i[safety])

    def attempt(self, j, success, gained, seconds, own, theirs, mask) -> dict[str, np.ndarray]:
        return {
            "yards_to_go": self.to_go[j].astype(float),
            "yards_to_goal": self.line[j].astype(float), "success": success[mask],
            "yards_gained": gained[mask], "seconds": np.minimum(seconds[mask], self.left[j]),
            "timeouts_used": own[mask], "opponent_timeouts_used": theirs[mask],
            "fourth": (self.down[j] == 4) * 1.0,
        }  # fmt: skip

    def turnover(self, i: np.ndarray, line: np.ndarray) -> None:
        self.end_drive(i, "no_score")
        # Failing on the drive that had to answer ends an overtime.
        self.new_drive(i, 1 - self.ball[i], line)

    def safety(self, i: np.ndarray) -> None:
        self.end_drive(i, "opponent_score")
        self.ball[i] = 1 - self.ball[i]
        self.scored(i, self.ball[i], 2)
        self.phase[i] = FREE
        self.finish(i[self.half[i] == 2])

    def go(self, i: np.ndarray) -> None:
        if not len(i):
            return
        w, rng = self.world, self.rng
        to_go, line = self.to_go[i], self.line[i]
        room = line - to_go
        quarter = np.where(self.half[i] == 2, 3, self.quarter(i))
        flag = desperate(quarter, self.diff(i), self.left[i]).astype(int)
        side = np.where(self.ball[i] == 0, 1, -1)
        odds = w.converts[np.clip(to_go, 1, 30) - 1, np.minimum(room, 40), flag]
        odds = odds + w.spread_slope * side * self.setup["favored"][i]
        odds = odds + w.total_slope * (self.setup["total"][i] - 45)
        good = rng.random(len(i)) < 1 / (1 + np.exp(-odds))
        group = np.searchsorted([1, 2, 4, 6, 10, 15], to_go)
        reach = w.past[group, np.clip(room, 1, FIELD) - 1]
        past = (rng.random(len(i))[:, None] < reach[:, 1:]).sum(1)
        flagged = good & (room == 0) & (rng.random(len(i)) < w.go.goal_penalty)
        scores = good & (past >= room) & ~flagged
        spot = np.where(flagged, np.maximum(np.rint(line * w.go.goal_penalty_spot), 1),
                        np.maximum(room - past, 1))  # fmt: skip
        back = ~good & (rng.random(len(i)) < w.go.failures.returned)
        d = np.clip(to_go, 1, 25) - 1
        net = w.fail_net[d, _pick(rng, w.fail_chance[d])]
        taken = np.rint(100 - (line - net))
        safety = ~good & ~back & (taken <= 0)
        taken = np.where(taken >= 100, 80, np.maximum(taken, 1))
        seconds, own, theirs = self.clock(i, w.seconds[self.pace(i), 1], rng.random(len(i)) < 0.25)
        keep = good & ~scores
        stop = np.where(scores, w.go.clock.stop["touchdown"], w.go.clock.stop["failure"])
        seconds = np.where(keep & ~flagged, seconds, stop)
        own, theirs = own & keep & ~flagged, theirs & keep & ~flagged
        lost = ~good & ~back & ~safety
        every = np.ones(len(i), bool)
        self.record(
            "goes", i, **self.attempt(i, good, line - spot, seconds, own, theirs, every),
            next_spot=np.where(keep, spot, np.where(lost, taken, np.nan)),
            kept=np.where(keep, 1, np.where(lost, 0, -1)),
            touchdown=np.where(scores, 1, np.where(back, 2, 0)), safety=safety, flagged=flagged,
        )  # fmt: skip
        self.spend(i, seconds, own, theirs)
        self.new_series(i[keep], spot[keep])
        self.touchdown(i[scores])
        self.touchdown(i[back], defense=True)
        self.turnover(i[lost], taken[lost])
        self.safety(i[safety])

    def field_goal(self, i: np.ndarray) -> None:
        if not len(i):
            return
        w, rng, line = self.world, self.rng, self.line[i]
        season = np.clip(self.setup["season"][i], 1999, 2025) - 1999
        chance = w.made[season, np.minimum(line, LONGEST_KICK) - 1, self.setup["roof"][i]]
        flagged = rng.random(len(i)) < w.kick.penalty
        good = ~flagged & (rng.random(len(i)) < chance)
        back = ~flagged & ~good & (rng.random(len(i)) < w.kick.returned)
        missed = ~flagged & ~good & ~back
        spot = np.where(flagged, np.maximum(line - np.rint(w.kick.penalty_yards), 1),
                        100 - np.maximum(line + 8, 20))  # fmt: skip
        seconds = np.full(len(i), w.kick.seconds)
        fourth = self.down[i] == 4
        self.record(
            "field_goals", i[fourth], yards_to_goal=line[fourth].astype(float),
            outcome=np.where(flagged, 2, good * 1)[fourth],
            next_spot=np.where(good | back, np.nan, spot)[fourth],
            seconds=np.minimum(seconds, self.left[i])[fourth],
            touchdown=np.where(back, 2, 0)[fourth],
        )  # fmt: skip
        self.left[i] = np.maximum(self.left[i] - seconds, 0)
        self.new_series(i[flagged], spot[flagged])
        made = i[good]
        self.end_drive(made, "field_goal")
        self.scored(made, self.ball[made], 3)
        over = self.overtime_score(made, False, np.ones(len(made), bool))
        self.finish(made[over])
        rest = made[~over]
        self.ball[rest], self.phase[rest] = 1 - self.ball[rest], KICK
        # An answer that only ties sends overtime on to the next score.
        self.touchdown(i[back], defense=True)
        self.turnover(i[missed], spot[missed])

    def punt(self, i: np.ndarray) -> None:
        if not len(i):
            return
        w, rng, line = self.world, self.rng, self.line[i]
        at = np.clip(line, CLOSEST, FARTHEST) - CLOSEST
        rare = w.punt.rare[at]
        kind = _pick(rng, np.column_stack([np.cumsum(rare, 1), np.ones(len(i))]))
        blocked, back, muff, scores, safety, flagged = (kind == k for k in range(6))
        usual = kind == 6
        spot = w.punt_spots[at, _pick(rng, w.punt_chance[at])]
        spot = np.where(rng.random(len(i)) < w.punt.touchback[at], 80, np.rint(spot))
        spot = np.where(blocked, np.clip(np.rint(100 - line + w.punt.blocked_net), 1, 99), spot)
        spot = np.where(muff, 100 - spot, spot)
        spot = np.where(flagged, np.maximum(line - np.rint(w.punt.penalty_yards), 1), spot)
        spot = np.clip(spot, 1, 99)
        ours, lost = muff | flagged, usual | blocked
        seconds = np.full(len(i), w.punt.seconds)
        self.record(
            "punts", i, yards_to_goal=line.astype(float), outcome=np.where(flagged, 1, blocked * 2),
            next_spot=np.where(ours | lost, spot, np.nan),
            kept=np.where(ours, 1, np.where(lost, 0, -1)), safety=safety,
            touchdown=np.where(scores, 1, np.where(back, 2, 0)),
            seconds=np.minimum(seconds, self.left[i]),
        )  # fmt: skip
        self.left[i] = np.maximum(self.left[i] - seconds, 0)
        self.new_series(i[ours], spot[ours])
        self.touchdown(i[scores])
        self.touchdown(i[back], defense=True)
        self.turnover(i[lost], spot[lost])
        self.safety(i[safety])


# --- Writing seasons down ------------------------------------------------------------------------


def schedule() -> pl.DataFrame:
    """The real games of 1999 to 2025: who was favored, the total, the roof, the rules."""
    from nfl.download import RAW

    keep = ["game_id", "season", "season_type", "spread_line", "total_line", "roof", "location"]
    games = [
        pl.scan_parquet(RAW / s.filename).select(keep).group_by("game_id").first()
        for s in wp_sources()
    ]
    return pl.concat(games, how="vertical_relaxed").drop_nulls().sort("game_id").collect()


def wp_sources() -> list:
    from nfl.sources import load_sources
    from nfl.wp.data import SEALED_FROM

    return [s for s in load_sources() if s.kind == "pbp" and s.season < SEALED_FROM]


def season_tables(
    world: World, games: pl.DataFrame, rng: np.random.Generator
) -> tuple[Tables, FourthTables]:
    """Play the whole schedule once. The same tables `nfl.wp.data` and `nfl.fourth.data` build."""
    setup = {
        "favored": games["spread_line"].to_numpy(),
        "total": games["total_line"].to_numpy(),
        "season": games["season"].cast(pl.Int64).to_numpy(),
        "roof": games["roof"].replace_strict(ROOFS, range(4), default=0).to_numpy(),
        "home": np.where((games["location"] == "Neutral").to_numpy(), 0.5, 1.0),
        "playoff": (games["season_type"] == "POST").to_numpy(),
    }
    sim = Games(world, setup, rng)
    n = games.height
    sim.log = {}
    sim.drive_outcome = np.full((n, MAX_DRIVES), "", dtype="U14")
    sim.drive_ends, sim.drive_next = (np.full((n, MAX_DRIVES), np.nan) for _ in range(2))
    sim.drive_clean = np.zeros((n, MAX_DRIVES), bool)
    won = sim.play()

    facts = games.with_columns(era_columns()).select(
        "game_id", "overtime_rule", "overtime_minutes", "extra_point_line", "kickoff_era", "roof",
        pl.col("season").cast(pl.Int64), playoff=pl.col("season_type") == "POST",
        total=pl.col("total_line"), game=pl.int_range(pl.len()), home_won=pl.Series(won),
        temp=pl.lit(None, pl.Float64), wind=pl.lit(None, pl.Float64),
    )  # fmt: skip

    def table(name: str) -> pl.DataFrame:
        parts = sim.log[name]
        columns = {k: np.concatenate([p[k] for p in parts]) for k in parts[0]}
        return (
            pl.DataFrame(columns)
            .join(facts, on="game", how="left", maintain_order="left")
            .with_columns(
                won=pl.when(pl.col("side") == 0).then("home_won").otherwise(1 - pl.col("home_won"))
            )
        )

    first = table("first_downs")
    where = first["game"].to_numpy(), first["drive"].to_numpy()
    first = first.with_columns(
        drive_outcome=pl.Series(sim.drive_outcome[where]).replace("", None),
        drive_seconds=pl.col("half_seconds") - pl.Series(sim.drive_ends[where]).fill_nan(None),
        next_spot=pl.Series(sim.drive_next[where]).fill_nan(None),
    )

    def named(column: str, names: dict[int, str | None]) -> pl.Expr:
        return pl.col(column).cast(pl.Int64).replace_strict(names, return_dtype=pl.String)

    team = named("touchdown", {0: None, 1: "own", 2: "opponent"})
    kept = pl.when(pl.col("kept") >= 0).then(pl.col("kept") == 1)
    spot = pl.col("next_spot").fill_nan(None)
    fails = pl.when("success").then(pl.lit("first_down")).otherwise(pl.lit("stopped"))
    flagged = pl.when("flagged").then(pl.lit("first_down_penalty"))
    goes = table("goes").with_columns(
        touchdown=team, kept=kept, next_spot=spot, outcome=flagged.otherwise(fails),
        timeouts_used=pl.col("timeouts_used").cast(pl.Int64),
        opponent_timeouts_used=pl.col("opponent_timeouts_used").cast(pl.Int64),
    )  # fmt: skip
    kicks = table("field_goals").with_columns(
        touchdown=team, next_spot=spot,
        outcome=named("outcome", {0: "missed", 1: "made", 2: "first_down_penalty"}),
    )  # fmt: skip
    punts = table("punts").with_columns(
        touchdown=team, kept=kept, next_spot=spot,
        outcome=named("outcome", {0: "punted", 1: "first_down_penalty", 2: "blocked"}),
    )  # fmt: skip
    kickoffs = table("kickoffs").with_columns(
        result=named("result", dict(enumerate(RESULTS))), start=pl.col("start").fill_nan(None)
    )
    return (
        Tables(first, kickoffs, table("tries"), facts),
        FourthTables(goes, kicks, punts),
    )


# --- The truth -----------------------------------------------------------------------------------


def true_chance(
    world: World, state: dict, choice: int, plays: int, rng: np.random.Generator
) -> tuple[float, float]:
    """The chance of winning if the team makes this choice, and its standard error.

    `state` is from the deciding team's side, as in `nfl.fourth.states.Fourth`, plus `kind`:
    "fourth_down" (choices go, field goal, punt), or "touchdown" (kick, go for two)."""
    total = square = count = 0.0
    while count < plays:
        n = int(min(200_000, plays - count))
        setup = {
            "favored": np.full(n, float(state["favored_by"])), "total": state["total"],
            "season": state["season"], "home": state["home"], "roof": ROOFS.index(state["roof"]),
        }  # fmt: skip
        g = Games(world, setup, rng)
        quarter = state["quarter"]
        g.half[:], g.left[:] = (quarter - 1) // 2, state["seconds_left"]
        g.score[:, 0], g.score[:, 1] = 60 + state["score_diff"], 60
        g.timeouts[:] = state["timeouts"], state["opponent_timeouts"]
        g.second[:] = 0 if state["receives_second_half"] else 1
        g.ball[:] = 0
        g.possession[:] = state.get("possession") or 0
        g.urgent_overtime = quarter > 4
        if state["kind"] == "fourth_down":
            g.phase[:], g.down[:] = SNAP, 4
            g.to_go[:], g.line[:] = state["yards_to_go"], state["yards_to_goal"]
        else:
            g.phase[:] = TRY
        g.forced = np.full(n, choice)
        won = g.play()
        total, square, count = total + won.sum(), square + (won**2).sum(), count + n
    mean = total / count
    return mean, float(np.sqrt((square / count - mean**2) / count))
