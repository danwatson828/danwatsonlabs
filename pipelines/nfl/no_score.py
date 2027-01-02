"""When a team near the goal line should not score, and the other team should let it.

    uv run python -m nfl.no_score check    # real games from 2010-23 each fit never saw
    uv run python -m nfl.no_score          # the shipped fit and 50 refits, ~8 minutes

Both numbers come from the last-two-minutes model (nfl.endgame): the best a team can do by playing
on from here, and what it has after a touchdown on this play. Only ties and leads of 1 or 2 to
overcome: with a lead already, the model is too sure of holding it. docs/evals/nfl-no-score-v0.md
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
from nfl.endgame import LEADS, SECONDS, STOPPED, Endgame, Solver
from nfl.fourth import data as fourth_data
from nfl.wp.data import SEALED_FROM, build_tables, load_plays
from nfl.wp.engine import MODEL, fit_tries
from nfl.wp.kickoff import Kickoffs

OUT = MODEL.parent / "gamecall" / "no-score.json"
TIMES = tuple(range(10, SECONDS + 1, 5))
SPOTS, DOWNS, BEHIND = tuple(range(1, 11)), (1, 2, 3), (0, 1, 2)
OURS = 1  # timeouts for the team with the ball. They barely change the answer
ORIGINS = [(2009, 2013), (2013, 2017), (2017, 2021), (2021, 2023)]
WORKERS = 3


@dataclass
class Scoring(Endgame):
    """Also keeps what each goal-to-go snap is worth, and a touchdown."""

    play: np.ndarray  # seconds - 1, down, yards to goal - 1, timeouts, their timeouts, lead
    touchdown: np.ndarray  # seconds, timeouts, their timeouts, lead

    def on(self, seconds, down, spot, mine, other, lead) -> float:
        return float(self.play[seconds - 1, down - 1, spot - 1, mine, other, lead + LEADS])

    def score(self, seconds, mine, other, lead) -> float:
        return float(self.touchdown[max(seconds - STOPPED, 0), mine, other, lead + LEADS])


class Recorder(Solver):
    def solve(self, seconds: int = SECONDS) -> Scoring:
        self.play = np.zeros((seconds, 3, len(SPOTS), *self.settled_shape()), np.float32)
        found = super().solve(seconds)
        scored = np.stack([self.touchdown[t] for t in range(seconds + 1)])
        return Scoring(found.first_down, found.fourth, self.play, scored)

    @staticmethod
    def settled_shape() -> tuple[int, int, int]:
        return (endgame.TIMEOUTS, endgame.TIMEOUTS, 2 * LEADS + 1)

    def _snap(self, t: int, down: int):
        best, parts = super()._snap(t, down)
        if down < 4:
            here = np.arange(len(SPOTS))  # goal to go, so the distance is the yard line
            self.play[t - 1, down - 1] = best[here, here]
        return best, parts


def grid(m: Scoring) -> np.ndarray:
    """Win chances playing on and after a touchdown: 2, behind, down, their timeouts, spot, time."""
    out = np.empty((2, len(BEHIND), len(DOWNS), endgame.TIMEOUTS, len(SPOTS), len(TIMES)))
    for (b, d, o, y, t), _ in np.ndenumerate(out[0]):
        lead, seconds = -BEHIND[b], TIMES[t]
        out[0, b, d, o, y, t] = m.on(seconds, DOWNS[d], SPOTS[y], OURS, o, lead)
        out[1, b, d, o, y, t] = m.score(seconds, OURS, o, lead)
    return out


# --- Real games ----------------------------------------------------------------------------------


def held_out(origin: tuple[int, int]) -> pl.DataFrame:
    """Snaps inside the 10 in seasons after the fit, with both numbers and who won."""
    last, end = origin
    plays = load_plays(RAW, tuple(dict.fromkeys([*fourth_data.EXTRA, *endgame.EXTRA])))
    old = plays.filter(pl.col("season") <= last)
    t = build_tables(old)
    m = endgame.fit(
        endgame.late_plays(old), fourth_data.build_tables(old).field_goals,
        Kickoffs.fit(t.kickoffs), fit_tries(t.tries), last, solver=Recorder,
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
            & (pl.col("yardline_100") <= 10)
            & (pl.col("ydstogo") == pl.col("yardline_100"))
            & pl.col("lead").is_between(-3.0, 3.0)
            & (pl.col("half_seconds_remaining") > 0)
        )
        .join(games, on="game_id")
    )
    out = []
    for r in rows.iter_rows(named=True):
        s, lead = int(r["half_seconds_remaining"]), int(r["lead"])
        mine, other = int(r["posteam_timeouts_remaining"]), int(r["defteam_timeouts_remaining"])
        ours = r["margin"] if r["posteam"] == r["home_team"] else -r["margin"]
        out.append({
            "game_id": r["game_id"], "lead": lead, "seconds": s, "scored": r["scored"],
            "play": m.on(s, int(r["down"]), int(r["yardline_100"]), mine, other, lead),
            "touchdown": m.score(s, mine, other, lead), "won": 0.5 + 0.5 * float(np.sign(ours)),
        })  # fmt: skip
    return pl.DataFrame(out)


def check() -> None:
    with ProcessPoolExecutor(WORKERS) as pool:
        rows = pl.concat(pool.map(held_out, ORIGINS))
    say = [
        pl.len().alias("snaps"), pl.col("game_id").n_unique().alias("games"),
        pl.col("play").mean().round(3), pl.col("touchdown").mean().round(3),
        pl.col("won").mean().round(3),
    ]  # fmt: skip
    group = (
        pl.when(pl.col("lead") > 0).then(pl.lit("ahead 1-3"))
        .when(pl.col("lead") > -3).then(pl.lit("tied or behind 1-2")).otherwise(pl.lit("behind 3"))
    )  # fmt: skip
    rows = rows.with_columns(group=group, edge=pl.col("play") - pl.col("touchdown"))
    with pl.Config(tbl_rows=40, tbl_cols=20, tbl_width_chars=200):
        print(rows.group_by("group").agg(say).sort("group"))
        ours = rows.filter(pl.col("lead").is_between(-2, 0))
        ours = ours.with_columns(
            call=pl.when(pl.col("edge") >= 0.02).then(pl.lit("don't score"))
            .when(pl.col("edge") <= -0.02).then(pl.lit("score")).otherwise(pl.lit("even"))
        )  # fmt: skip
        print(ours.group_by("call", "scored").agg(say).sort("call", "scored"))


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
    """Tenths of a point, and how many refits favor playing on."""
    agree = (refits[:, 0] > refits[:, 1]).sum(0)
    play, touchdown = np.rint(1000 * ours).astype(int)
    # A touchdown is worth the same from any yard line and down.
    return {
        "times": TIMES, "spots": SPOTS, "downs": DOWNS, "behind": BEHIND, "refits": len(refits),
        "play": play.ravel().tolist(), "touchdown": touchdown[:, 0, :, 0].ravel().tolist(),
        "agree": agree.ravel().tolist(),
    }  # fmt: skip


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]:
        check()
    else:
        from nfl.draws import DRAWS, folder
        from nfl.endgame_draws import prepare

        if not (folder() / "endgame-plays.pkl").exists():
            prepare()
        with ProcessPoolExecutor(WORKERS) as pool:
            ours, *refits = pool.map(refit, range(-1, DRAWS))
        OUT.write_text(json.dumps(pack(ours, np.stack(refits)), separators=(",", ":")) + "\n")
        print(OUT, OUT.stat().st_size)
