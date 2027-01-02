"""The last two minutes, played out snap by snap.

The win probability model learns from final results. This one works backward from 0:00 instead: at
every second it values each choice (attack, run, kneel, kick, punt) by what it leads to, and takes
the best one. The rates come from real plays; the rules supply the rest.

    model = fit(late_plays(plays), field_goals, kickoffs, tries, season)
    model.first_down[seconds, yards to goal, timeouts, their timeouts, lead + LEADS]

One team is as good as another here. `Adjusted` adds the point spread. Rules for judging it, set
before it was scored: docs/evals/nfl-endgame-v0.md
"""

from collections import deque
from dataclasses import dataclass, fields

import numpy as np
import polars as pl
from scipy.optimize import minimize
from scipy.special import expit, logit

from nfl.fourth.data import KICK_YARDS
from nfl.fourth.field_goal import KICK_SPOT, LONGEST, FieldGoal
from nfl.wp.data import check_unsealed
from nfl.wp.engine import Engine, TryRates
from nfl.wp.first_down import PUNT, PUNT_NET, PUNT_TOUCHBACK, can_kneel_out
from nfl.wp.kickoff import KICKING_TD, RECOVERED, RETURN_TD, Kickoffs, Spread

SECONDS = 120  # past the two-minute warning, so nothing stops the clock for free
LEADS = 11  # bigger leads than this count as settled
FIELD, TO_GO, TIMEOUTS = 99, 15, 4
LEAD = np.arange(-LEADS, LEADS + 1)
# A team that needs a touchdown throws deeper than one a field goal helps, above all near the goal.
NEEDS = {"touchdown": slice(0, LEADS - 3), "field_goal": slice(LEADS - 3, None)}
EXTRA = [
    "play_type", "out_of_bounds", "incomplete_pass", "qb_spike", "qb_kneel", "interception",
    "fumble_lost", "timeout_team",
]  # fmt: skip

# Seconds, measured on 1999-2009. A play's own length, then what runs off before the next snap
# when nothing stops the clock: hurrying, using the whole play clock, or spiking the ball.
STOPPED, INBOUNDS, KNEEL, KICK = 5, 7, 3, 5
HURRY = ((9, 0.25), (14, 0.5), (20, 0.25))
WAIT, SPIKE = 37, 11
NEAR = (5, 10, 20, 50, FIELD)  # plays gain different amounts near the goal line
LAST_PLAY = 8  # with this long left, a team far out can only heave it
HEAVE_FROM = 40  # and from here it may choose to
ONE_SCORE = 8  # the mix is used, and was tested, this close
GAINS = (-10, -7, -5, -3, -2, -1, *range(21), 23, 27, 32, 40, 50, 75)
EASE = 30  # seconds over which the mix comes in
PRIOR = 30  # plays from the wider group that steady a thin one


# --- What plays lead to --------------------------------------------------------------------------


def late_plays(plays: pl.DataFrame) -> pl.DataFrame:
    """Snaps in the last two minutes of one- and two-score games, with where the next one was."""
    check_unsealed(plays)
    after = ["posteam", "down", "yardline_100"]
    lead = pl.col("posteam_score") - pl.col("defteam_score")
    return (
        plays.filter(pl.col("down").is_not_null() & pl.col("posteam").is_not_null())
        .with_columns(pl.col(c).shift(-1).over("game_id").alias(f"next_{c}") for c in after)
        .filter(
            (pl.col("qtr") == 4) & (pl.col("half_seconds_remaining") <= SECONDS)
            & (lead.abs() <= LEADS)
        )
        .with_columns(
            lead=lead,
            kept=(pl.col("next_posteam") == pl.col("posteam")).fill_null(False),
            scored=(pl.col("td_team") == pl.col("posteam")).fill_null(False),
            lost=(pl.col("interception") == 1) | (pl.col("fumble_lost") == 1),
            stops=(pl.col("incomplete_pass") == 1)
            | (pl.col("out_of_bounds") == 1)
            | (pl.col("play_type") == "no_play"),
        )
        .with_columns(
            gain=pl.when("scored")
            .then(pl.col("yardline_100"))
            # Penalties that gave a first down count as gaining one.
            .when(pl.col("kept") & (pl.col("play_type") == "no_play"))
            .then(
                pl.max_horizontal(pl.col("yardline_100") - pl.col("next_yardline_100"), "ydstogo")
            )
            .when(pl.col("kept"))
            .then(pl.col("yardline_100") - pl.col("next_yardline_100"))
            .otherwise(0)
        )
    )  # fmt: skip


@dataclass
class Plays:
    """What one kind of play leads to: a chance for each gain, with the clock stopped or not."""

    stops: np.ndarray  # by gain
    runs: np.ndarray
    lost: float  # turnovers
    down_field: float  # yards past the line where the other team takes over

    @classmethod
    def of(cls, rows: pl.DataFrame, wider: "Plays | None" = None) -> "Plays":
        lost = rows["lost"].fill_null(False).to_numpy()
        gain, stops = rows["gain"].to_numpy().astype(float)[~lost], rows["stops"].to_numpy()[~lost]
        nearest = np.abs(gain[:, None] - np.array(GAINS)).argmin(1)
        # A touchdown is rounded up, so it still reaches the end zone.
        scored = rows["scored"].to_numpy()[~lost]
        up = np.minimum(np.searchsorted(GAINS, gain), len(GAINS) - 1)
        nearest = np.where(scored, up, nearest)
        count = [
            np.bincount(nearest[which], minlength=len(GAINS)).astype(float)
            for which in (stops == 1, stops != 1)
        ]
        turnovers, n = float(lost.sum()), rows.height
        if wider is not None:
            count = [c + PRIOR * w for c, w in zip(count, (wider.stops, wider.runs), strict=True)]
            turnovers, n = turnovers + PRIOR * wider.lost, n + PRIOR
        taken = rows.filter(
            pl.col("lost") & ~pl.col("kept") & pl.col("next_yardline_100").is_not_null()
        )
        past = taken["yardline_100"] - (100 - taken["next_yardline_100"])
        where = (
            float(past.mean()) if taken.height >= PRIOR else (wider.down_field if wider else 10.0)
        )
        return cls(*((c / n).astype(np.float32) for c in count), np.float32(turnovers / n), where)


def play_table(rows: pl.DataFrame) -> dict[tuple, Plays]:
    """Attacking plays by down and distance to the goal line, last heaves, and leaders' runs."""
    usual = rows.filter(
        (
            (pl.col("play_type").is_in(["pass", "run"]))
            & (pl.col("kept") | pl.col("scored") | pl.col("lost") | (pl.col("down") == 4))
        )
        | (
            (pl.col("play_type") == "no_play")
            & pl.col("kept")
            & (pl.col("next_down") == 1)
            & ((pl.col("down") > 1) | (pl.col("gain") > pl.col("ydstogo")))
        )
    ).filter((pl.col("qb_kneel") != 1) & (pl.col("qb_spike") != 1))
    # A failed fourth down hands the ball over: how far it got doesn't matter, only that it failed.
    usual = usual.with_columns(
        gain=pl.when((pl.col("down") == 4) & ~pl.col("kept") & ~pl.col("scored"))
        .then(0)
        .otherwise("gain")
    )
    time, needs = pl.col("half_seconds_remaining"), pl.col("lead") <= -4
    heaves = usual.filter(
        (pl.col("lead") <= 0) & (time <= LAST_PLAY) & (pl.col("yardline_100") > NEAR[2])
    )
    table = {"heave": Plays.of(heaves)}
    for need, who in (("touchdown", needs), ("field_goal", ~needs & (pl.col("lead") <= 0))):
        attack = usual.filter(who & (time > LAST_PLAY))
        early, fourth = attack.filter(pl.col("down") < 4), attack.filter(pl.col("down") == 4)
        wide = Plays.of(early)
        for low, high in zip((0, *NEAR[:-1]), NEAR, strict=True):
            here = pl.col("yardline_100").is_between(low + 1, high)
            table[need, "early", high] = Plays.of(early.filter(here), wide)
            table[need, "fourth", high] = Plays.of(fourth.filter(here), table[need, "early", high])
    runs = usual.filter((pl.col("lead") >= 0) & (pl.col("play_type") == "run"))
    table["run"] = Plays.of(runs)
    return table


# --- Working backward ----------------------------------------------------------------------------


def settled() -> np.ndarray:
    return (np.sign(LEAD) + 1) / 2


def at(value: np.ndarray, points: int) -> np.ndarray:
    """Values by lead, seen from a lead `points` higher."""
    want = LEAD + points
    out = value[..., np.clip(want + LEADS, 0, 2 * LEADS)]
    return np.where(want > LEADS, 1.0, np.where(want < -LEADS, 0.0, out))


def theirs(value: np.ndarray) -> np.ndarray:
    """The other team's value, seen from this side. Last axes: timeouts, their timeouts, lead."""
    return np.float32(1) - np.swapaxes(value, -3, -2)[..., ::-1]


@dataclass
class Endgame:
    # seconds left, yards to goal - 1, timeouts, their timeouts, lead + LEADS
    first_down: np.ndarray
    fourth: dict[str, np.ndarray]  # by choice: seconds, to go - 1, then the same

    def value(self, seconds, spot, mine, other, lead) -> np.ndarray:
        """First and 10, or goal to go."""
        t = np.clip(np.rint(seconds), 0, SECONDS).astype(int)
        spot, mine, other, lead = (np.rint(x).astype(int) for x in (spot, mine, other, lead))
        inside = self.first_down[t, spot - 1, mine, other, np.clip(lead, -LEADS, LEADS) + LEADS]
        return np.where(lead > LEADS, 1.0, np.where(lead < -LEADS, 0.0, inside))


class Solver:
    def __init__(
        self, plays: dict, make: np.ndarray, kick: Spread, onside: Spread, one: float, two: float,
        choices: bool = False,
    ):  # fmt: skip
        self.plays, self.make, self.one, self.two = plays, make, one, two
        self.kick, self.onside, self.choices = kick, onside, choices
        yards = np.arange(1, FIELD + 1)
        self.goes = [
            (np.clip(yards - g, 1, FIELD) - 1, yards - g <= 0, np.arange(1, TO_GO + 1) - g)
            for g in GAINS
        ]

    def solve(self, seconds: int = SECONDS) -> Endgame:
        shape = (TO_GO, FIELD, TIMEOUTS, TIMEOUTS, len(LEAD))
        end = np.broadcast_to(settled(), shape).astype(np.float32)
        self.first = np.zeros((seconds + 1, *shape[1:]), np.float32)
        self.first[0] = end[0]
        self.snap = deque([[end] * 4], maxlen=INBOUNDS + 1)  # by down, stopped clock
        self.running = deque([[end] * 4], maxlen=INBOUNDS + 1)  # by down, clock moving
        self.past = {0: [end] * 4}  # every down, as far back as a full play clock
        self.kicked = {0: self._kicks_off(0)}
        self.touchdown = {0: self._touchdown(0)}
        fourth = {c: [np.where(True, end, 0)] for c in ("go", "field_goal", "punt")}
        for t in range(1, seconds + 1):
            downs = [None] * 4
            for down in (4, 3, 2, 1):
                downs[down - 1], parts = self._snap(t, down)
                if down == 4 and self.choices:
                    for c, v in parts.items():
                        fourth[c].append(v)
            self.past[t] = downs
            self.past.pop(t - 50, None)
            self.snap.append(downs)
            first = downs[0]
            spots = np.arange(FIELD)
            self.first[t] = first[np.minimum(spots + 1, 10) - 1, spots]
            self.running.append([self._clock_runs(t, d) for d in range(4)])
            self.kicked[t] = self._kicks_off(t)
            self.touchdown[t] = self._touchdown(t)
        packed = {c: np.stack(v) for c, v in fourth.items()} if self.choices else {}
        return Endgame(self.first, packed)

    # After a play that leaves the clock running, both sides may stop it.
    def _clock_runs(self, t: int, d: int) -> np.ndarray:
        def later(seconds: int, down: int) -> np.ndarray:
            return self.past[max(t - seconds, 0)][down]

        hurry = sum(share * later(s, d) for s, share in HURRY)
        best = np.maximum(hurry, later(WAIT, d))
        if d < 3:
            best = np.maximum(best, later(SPIKE, d + 1))
        now = later(0, d)
        stop = np.zeros_like(best)
        stop[:, :, 1:] = now[:, :, :-1]
        best[:, :, 1:] = np.maximum(best[:, :, 1:], stop[:, :, 1:])
        best[:, :, :, 1:] = np.minimum(
            best[:, :, :, 1:], np.maximum(now[:, :, :, :-1], stop[:, :, :, 1:])
        )
        return best

    def _after(
        self,
        t: int,
        seconds: int,
        down: int,
        k: int,
        running: bool,
        here: slice,
        leads: slice = slice(None),
    ) -> np.ndarray:
        """The value once a play from the yard lines `here` has gained `GAINS[k]`."""
        left = max(t - seconds, 0)
        spot, scored, to_go = self.goes[k]
        spot, scored = spot[here], scored[here]
        states = self._at(self.running if running else self.snap, t, left)
        fresh = states[0][np.minimum(spot + 1, 10) - 1, spot][..., leads]
        out = np.empty((TO_GO, *fresh.shape), np.float32)
        failed = self._over(left, spot + 1)[..., leads] if down == 4 else None
        for i, need in enumerate(to_go):
            if need <= 0:
                out[i] = fresh
            elif down < 4:
                out[i] = states[down][min(need, TO_GO) - 1, spot][..., leads]
            else:
                out[i] = failed
        out[:, scored] = self.touchdown[left][..., leads]
        return out

    @staticmethod
    def _at(kept: deque, t: int, left: int) -> list[np.ndarray]:
        # `kept` ends at second t - 1.
        return kept[len(kept) - (t - left)]

    def _over(self, left: int, spot: np.ndarray) -> np.ndarray:
        """The other team takes over with `spot` yards behind it."""
        return theirs(self.first[left][np.clip(100 - spot, 1, FIELD) - 1])

    def _play(
        self, t: int, down: int, p: Plays, here: slice = slice(None), leads: slice = slice(None)
    ) -> np.ndarray:
        total = 0.0
        for k in range(len(GAINS)):
            if p.stops[k] > 0:
                total = total + p.stops[k] * self._after(t, STOPPED, down, k, False, here, leads)
            if p.runs[k] > 0:
                total = total + p.runs[k] * self._after(t, INBOUNDS, down, k, True, here, leads)
        yards = np.arange(1, FIELD + 1)[here]
        lost = self._over(max(t - INBOUNDS, 0), np.maximum(yards - p.down_field, 1).astype(int))
        return total + p.lost * lost[..., leads]

    def _snap(self, t: int, down: int) -> tuple[np.ndarray, dict[str, np.ndarray]]:
        kind = "fourth" if down == 4 else "early"
        go = np.empty((TO_GO, FIELD, TIMEOUTS, TIMEOUTS, len(LEAD)), np.float32)
        for low, high in zip((0, *NEAR[:-1]), NEAR, strict=True):
            here = slice(low, high)
            for need, leads in NEEDS.items():
                far = low >= NEAR[2]
                if far and t <= LAST_PLAY:
                    value = self._play(t, down, self.plays["heave"], here, leads)
                else:
                    value = self._play(t, down, self.plays[need, kind, high], here, leads)
                    if far and t <= HEAVE_FROM:
                        heave = self._play(t, down, self.plays["heave"], here, leads)
                        value = np.maximum(value, heave)
                go[:, here, ..., leads] = value
        choices = {"go": np.maximum(go, self._play(t, down, self.plays["run"]))}
        kneel = self._after(t, KNEEL, down, GAINS.index(-1), True, slice(None))
        if down < 4:
            choices["go"] = np.maximum(choices["go"], kneel)
        left = max(t - KICK, 0)
        yards = np.arange(1, FIELD + 1)
        spot = 100 - np.maximum(yards + KICK_SPOT, 20)  # where the other team would start
        missed = theirs(self.first[left][np.clip(spot, 1, FIELD) - 1])
        good = self.make[:, None, None, None]
        kick = good * at(self.kicked[left], 3)[None] + (1 - good) * missed
        choices["field_goal"] = np.where(good > 0, kick, 0)[None]
        if down == 4:
            left = max(t - PUNT, 0)
            lands = np.where(yards - PUNT_NET > 0, 100 - (yards - PUNT_NET), PUNT_TOUCHBACK)
            choices["punt"] = theirs(self.first[left][np.clip(lands, 1, FIELD) - 1])[None]
        best = choices["go"]
        for c in ("field_goal", "punt"):
            if c in choices:
                best = np.maximum(best, choices[c])
        return best.astype(np.float32), {
            c: np.broadcast_to(v, best.shape).astype(np.float32) for c, v in choices.items()
        }

    # Kicking off, from the kicking team's side: [timeouts, their timeouts, lead].
    def _kicks_off(self, t: int) -> np.ndarray:
        deep = self._kick(t, self.kick)
        short = self._kick(t, self.onside)
        return np.where(LEAD < 0, np.maximum(deep, short), deep)

    def _kick(self, t: int, spread: Spread) -> np.ndarray:
        if t == 0:
            return np.broadcast_to(settled(), (TIMEOUTS, TIMEOUTS, len(LEAD))).copy()
        total = 0.0
        for result, start, seconds, chance in zip(
            spread.result, spread.start, spread.seconds, spread.chance, strict=True
        ):
            left = max(t - round(seconds), 0)
            spot = int(np.clip(round(start), 1, FIELD)) - 1
            if result == RETURN_TD:
                value = at(self._even(left), -7)
            elif result == KICKING_TD:
                value = at(self._even(left), 7)
            elif result == RECOVERED:
                value = self.first[left][spot]
            else:
                value = theirs(self.first[left][spot])
            total = total + chance * value
        return total

    def _even(self, t: int) -> np.ndarray:
        """Too rare to follow further: after a kick is returned, the lead decides."""
        return np.broadcast_to(settled(), (TIMEOUTS, TIMEOUTS, len(LEAD)))

    def _touchdown(self, t: int) -> np.ndarray:
        k = self.kicked[t]
        none, one, two = (at(k, 6 + p) for p in (0, 1, 2))
        return np.maximum(
            self.one * one + (1 - self.one) * none, self.two * two + (1 - self.two) * none
        )


def fit(
    rows: pl.DataFrame, field_goals: pl.DataFrame, kickoffs: Kickoffs, tries: TryRates,
    season: int, choices: bool = False, around: int | None = None, solver: type[Solver] = Solver,
) -> Endgame:  # fmt: skip
    """`season` picks the kickoff and extra-point rules. Kickers are the latest ones, or those of
    the seasons `around` one."""
    kicker = FieldGoal.fit(field_goals, around=around)
    yards = np.arange(1, FIELD + 1).astype(float)
    n = len(yards)
    good = kicker.success({
        "yards_to_goal": yards, "season": np.full(n, float(season)),
        "roof": np.full(n, "outdoors"),
    })  # fmt: skip
    make = np.where(yards + KICK_YARDS > LONGEST, 0.0, good).astype(np.float32)
    era = max((e for e in kickoffs.normal if e <= season), default=min(kickoffs.normal))
    rules = max((e for e in kickoffs.onside if e <= season), default=min(kickoffs.onside))
    line = max((e for e in tries.extra_point if tries.extra_point[e] > 0), default=0)
    one = tries.extra_point[2 if season < 2015 and 2 in tries.extra_point else line]
    return solver(
        play_table(rows), make, kickoffs.normal[era], kickoffs.onside[rules], one, tries.two_point,
        choices,
    ).solve()  # fmt: skip


# --- Team strength -------------------------------------------------------------------------------


def weigh(raw: np.ndarray, favored_by: np.ndarray, won: np.ndarray) -> np.ndarray:
    """The intercept, slope and spread that fit results best. `raw` is in log odds."""
    x = np.column_stack([np.ones(len(won)), raw, favored_by / 10])

    def loss(b: np.ndarray) -> float:
        m = x @ b
        pull = 5 * ((b - np.array([0, 1, 0])) ** 2).sum()
        return float((np.logaddexp(0, m) - won * m).sum() + pull)

    return minimize(loss, np.array([0.0, 1, 0]), method="L-BFGS-B").x


@dataclass
class Adjusted:
    """The endgame's answer, moved by the point spread and by how real games compare with it."""

    model: Endgame
    weights: np.ndarray  # intercept, slope, spread

    @staticmethod
    def _raw(model: Endgame, f: dict[str, np.ndarray]) -> np.ndarray:
        p = model.value(
            f["half_seconds"], f["yards_to_goal"], f["timeouts"], f["opponent_timeouts"],
            f["score_diff"],
        )  # fmt: skip
        return logit(np.clip(p, 0.002, 0.998))

    @classmethod
    def fit(cls, model: Endgame, f: dict[str, np.ndarray], won: np.ndarray) -> "Adjusted":
        return cls(model, weigh(cls._raw(model, f), f["favored_by"], won))

    def predict(self, f: dict[str, np.ndarray]) -> np.ndarray:
        a, b, c = self.weights
        return expit(a + b * self._raw(self.model, f) + c * f["favored_by"] / 10)


@dataclass
class Mixed(Engine):
    """The win engine, with its late first downs mixed with the endgame's, in log odds."""

    ending: Adjusted | None = None

    @classmethod
    def of(cls, win: Engine, ending: Adjusted) -> "Mixed":
        return cls(**{f.name: getattr(win, f.name) for f in fields(Engine)}, ending=ending)

    def _first_down(self, s: dict[str, np.ndarray]) -> np.ndarray:
        out = super()._first_down(s)
        here = mixed(s)
        if here.any():
            f = {k: v[here] for k, v in s.items()}
            now = logit(np.clip(out[here], 0.001, 0.999))
            new = logit(np.clip(self.ending.predict(f), 0.001, 0.999))
            share = weight(f["half_seconds"])
            out[here] = expit((1 - share) * now + share * new)
        return out


def weight(seconds: np.ndarray) -> np.ndarray:
    """The endgame's share of the mix: none at 2:00, half from 1:30, so answers don't jump."""
    return 0.5 * np.clip((SECONDS - seconds) / EASE, 0, 1)


def mixed(s: dict[str, np.ndarray]) -> np.ndarray:
    """Where the mix is used: late, one score, and not settled by kneeling."""
    left = s["half_seconds"]
    late = (s["first_half"] == 0) & (left > 0) & (left <= SECONDS)
    return late & (np.abs(s["score_diff"]) <= ONE_SCORE) & ~can_kneel_out(s)
