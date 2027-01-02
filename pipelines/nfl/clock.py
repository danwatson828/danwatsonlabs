"""Running the clock late: hurry, spike or call timeout, and how much time is left after a stop.

    uv run python -m nfl.clock check    # real games from 2010-23 each fit never saw
    uv run python -m nfl.clock          # the shipped fit and 50 refits, ~8 minutes

Behind or tied with the ball and the clock running, each choice is worth what it leads to in the
last-two-minutes model (nfl.endgame). docs/evals/nfl-clock-v0.md
"""

import json
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass

import numpy as np
import polars as pl

from nfl import endgame
from nfl.download import RAW
from nfl.endgame import FIELD, HURRY, LEADS, SECONDS, SPIKE, TIMEOUTS, TO_GO, WAIT, Endgame, Solver
from nfl.fourth import data as fourth_data
from nfl.no_score import ORIGINS, WORKERS
from nfl.wp.data import SEALED_FROM, build_tables, load_plays
from nfl.wp.engine import MODEL, fit_tries
from nfl.wp.kickoff import Kickoffs

OUT = MODEL.parent / "gamecall" / "clock.json"
TIMES = (10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 105, 120)
SPOTS = (5, 10, 20, 30, 40, 50, 60, 75)  # yards to the goal line
NEXT = ((1, 10), (2, 5), (2, 10), (3, 2), (3, 7))  # the down and distance coming up
BEHIND = tuple(range(0, 9))
CHOICES = ("timeout", "hurry", "spike", "wait")
THEIRS = 1  # the other team's timeouts. They barely matter to a team that's behind


@dataclass
class Clock(Endgame):
    """Also keeps each choice's value once a play ends in bounds, and every snap's value."""

    # choice, seconds - 1, next down and distance, spot, timeouts, their timeouts, lead
    running: np.ndarray
    snap: np.ndarray  # seconds, down - 1, to go - 1, spot - 1, timeouts, theirs, lead: -LEADS..0


class Recorder(Solver):
    snaps = False

    def solve(self, seconds: int = SECONDS) -> Clock:
        shape = (len(NEXT), len(SPOTS), TIMEOUTS, TIMEOUTS, 2 * LEADS + 1)
        self.kept = np.zeros((len(CHOICES), seconds, *shape), np.float32)
        self.every = []
        found = super().solve(seconds)
        every = np.stack(self.every) if self.snaps else np.empty(0)
        return Clock(found.first_down, found.fourth, self.kept, every)

    def _clock_runs(self, t: int, d: int) -> np.ndarray:
        if d == 0 and self.snaps:
            self.every.append(np.stack(self.past[t][:3])[..., : LEADS + 1].astype(np.float16))
        for n, (down, to_go) in enumerate(NEXT):
            if down == d + 1:
                spots = np.array(SPOTS) - 1
                here = np.minimum(to_go, SPOTS) - 1, spots
                self.kept[:, t - 1, n] = self._choices(t, d, here)
        return super()._clock_runs(t, d)

    def _choices(self, t: int, d: int, here: tuple) -> np.ndarray:
        def later(seconds: int, down: int) -> np.ndarray:
            return self.past[max(t - seconds, 0)][down][here]

        now = later(0, d)
        stop = np.zeros_like(now)
        stop[:, 1:] = now[:, :-1]
        moves = [
            sum(share * later(s, d) for s, share in HURRY),
            later(SPIKE, d + 1),
            later(WAIT, d),
        ]
        # The defense can answer any choice that lets the clock run.
        for v in moves:
            v[:, :, 1:] = np.minimum(v[:, :, 1:], np.maximum(now[:, :, :-1], stop[:, :, 1:]))
        return np.stack([stop, *moves])


class Snaps(Recorder):
    snaps = True


def grid(m: Clock) -> np.ndarray:
    """choice, behind, next down, spot, timeouts, time."""
    leads = LEADS - np.array(BEHIND)
    times = np.array(TIMES) - 1
    at = m.running[:, times][:, :, :, :, :, THEIRS][..., leads]
    return at.transpose(0, 5, 2, 3, 4, 1)


# --- Real games ----------------------------------------------------------------------------------


def held_out(origin: tuple[int, int]) -> pl.DataFrame:
    """First to third downs when tied or behind, in seasons after the fit, with who won."""
    last, end = origin
    plays = load_plays(RAW, tuple(dict.fromkeys([*fourth_data.EXTRA, *endgame.EXTRA])))
    old = plays.filter(pl.col("season") <= last)
    t = build_tables(old)
    m = endgame.fit(
        endgame.late_plays(old), fourth_data.build_tables(old).field_goals,
        Kickoffs.fit(t.kickoffs), fit_tries(t.tries), last, solver=Snaps,
    )  # fmt: skip
    new = plays.filter((pl.col("season") > last) & (pl.col("season") <= end))
    games = pl.read_csv(RAW / "games.csv", infer_schema_length=None).select(
        "game_id", "home_team", margin=pl.col("home_score").cast(pl.Float64, strict=False)
        - pl.col("away_score").cast(pl.Float64, strict=False),
    )  # fmt: skip
    rows = (
        endgame.late_plays(new)
        .drop("home_team", strict=False)
        .filter(
            pl.col("down").cast(pl.Int64).is_between(1, 3)
            & pl.col("lead").is_between(-8.0, 0.0)
            & (pl.col("half_seconds_remaining") > 0)
        )
        .join(games, on="game_id")
    )
    out = []
    for r in rows.iter_rows(named=True):
        s, lead = int(r["half_seconds_remaining"]), int(r["lead"])
        mine, other = int(r["posteam_timeouts_remaining"]), int(r["defteam_timeouts_remaining"])
        ours = r["margin"] if r["posteam"] == r["home_team"] else -r["margin"]
        to_go = int(np.clip(r["ydstogo"], 1, TO_GO))
        spot = int(np.clip(r["yardline_100"], 1, FIELD))
        said = m.snap[s - 1, int(r["down"]) - 1, to_go - 1, spot - 1, mine, other, lead + LEADS]
        out.append({
            "game_id": r["game_id"], "lead": lead, "seconds": s, "said": float(said),
            "won": 0.5 + 0.5 * float(np.sign(ours)),
        })  # fmt: skip
    return pl.DataFrame(out)


def check() -> None:
    with ProcessPoolExecutor(WORKERS) as pool:
        rows = pl.concat(pool.map(held_out, ORIGINS))
    score = (
        pl.when(pl.col("lead") == 0).then(pl.lit("tied"))
        .when(pl.col("lead") >= -3).then(pl.lit("down 1-3")).otherwise(pl.lit("down 4-8"))
    )  # fmt: skip
    time = (
        pl.when(pl.col("seconds") > 60).then(pl.lit("1:01-2:00"))
        .when(pl.col("seconds") > 30).then(pl.lit("0:31-1:00")).otherwise(pl.lit("0:01-0:30"))
    )  # fmt: skip
    rows = rows.with_columns(score=score, time=time)
    say = [
        pl.len().alias("snaps"), pl.col("game_id").n_unique().alias("games"),
        (100 * pl.col("said").mean()).round(1).alias("said"),
        (100 * pl.col("won").mean()).round(1).alias("won"),
    ]  # fmt: skip
    rng = np.random.default_rng(2026)
    with pl.Config(tbl_rows=40, tbl_cols=20, tbl_width_chars=200):
        print(rows.select(say))
        for by in (["score"], ["score", "time"]):
            print(rows.group_by(by).agg(say).sort(by))
        for (name,), g in rows.group_by("score", maintain_order=True):
            one = g.group_by("game_id").agg(d=(pl.col("won") - pl.col("said")).sum(), n=pl.len())
            d, n = one["d"].to_numpy(), one["n"].to_numpy()
            pick = rng.integers(0, len(d), (2000, len(d)))
            gaps = 100 * d[pick].sum(1) / n[pick].sum(1)
            print(name, "won minus said, 90% range:", np.quantile(gaps, [0.05, 0.95]).round(1))


# --- The app's file ------------------------------------------------------------------------------


def refit(number: int) -> np.ndarray:
    """The same resampled games as nfl.endgame_draws. Number -1 is the shipped fit."""
    from nfl.draws import folder, resample
    from nfl.endgame_draws import _repeated
    from nfl.wp import engine as wp

    rows, kicks, _, ids = pickle.loads((folder() / "endgame-plays.pkl").read_bytes())
    win = wp.load() if number < 0 else wp.load(folder() / f"wp-{number:03}.json")
    if number >= 0:
        draws = resample(ids, number)
        rows, kicks = _repeated(rows, draws), _repeated(kicks, draws)
    return grid(endgame.fit(rows, kicks, win.kickoffs, win.tries, SEALED_FROM, solver=Recorder))


def pack(ours: np.ndarray, refits: np.ndarray) -> dict:
    """The best choice, its chance and its lead on the next best, in tenths of a point."""
    agree = (refits.argmax(1) == ours.argmax(0)).sum(0)
    tenths = np.rint(1000 * ours).astype(int)
    first, second = np.sort(tenths, axis=0)[:-3:-1]
    return {
        "times": TIMES, "spots": SPOTS, "next": NEXT, "behind": BEHIND, "choices": CHOICES,
        "refits": len(refits), "best": ours.argmax(0).ravel().tolist(),
        "chance": first.ravel().tolist(), "gap": (first - second).ravel().tolist(),
        "agree": agree.ravel().tolist(),
    }  # fmt: skip


def main() -> None:
    from nfl.draws import DRAWS, folder
    from nfl.endgame_draws import prepare

    if not (folder() / "endgame-plays.pkl").exists():
        prepare()
    with ProcessPoolExecutor(WORKERS) as pool:
        ours, *refits = pool.map(refit, range(-1, DRAWS))
    OUT.write_text(json.dumps(pack(ours, np.stack(refits)), separators=(",", ":")) + "\n")
    print(OUT, OUT.stat().st_size)


if __name__ == "__main__":
    check() if sys.argv[1:] == ["check"] else main()
