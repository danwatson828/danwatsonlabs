"""Fourth downs whose right answer nobody would argue with, and a table of late choices.

uv run python -m nfl.endgame_spots        # models fitted on 1999-2009, or through the season given
"""

import sys

import numpy as np
import polars as pl

from nfl import endgame
from nfl.download import RAW
from nfl.endgame import FIELD, LEADS, Endgame
from nfl.fourth import data as fourth_data
from nfl.wp.data import build_tables, load_plays
from nfl.wp.engine import fit_tries
from nfl.wp.kickoff import Kickoffs


def choices(m: Endgame, t: int, spot: int, to_go: int, lead: int, mine=0, other=0) -> dict:
    where = (t, to_go - 1, spot - 1, mine, other, lead + LEADS)
    return {c: float(v[where]) for c, v in m.fourth.items()}


def problems(m: Endgame) -> list[str]:
    found = []
    for t in (3, 5, 10, 15, 20, 30):
        for spot in range(5, 21):
            for to_go in (3, 5, 10):
                if to_go > spot:
                    continue
                for lead in (0, -1, -2, -3) if t <= 10 else (0, -1, -2):
                    c = choices(m, t, spot, to_go, lead)
                    if max(c, key=c.get) != "field_goal":
                        found.append(f"should kick: {lead:+d}, 4th and {to_go} at {spot}, {t}s {c}")
    for t in (1, 3, 5):
        for spot in range(5, 40, 5):
            for lead in range(-8, -3):
                c = choices(m, t, spot, 5, lead)
                if max(c, key=c.get) != "go":
                    found.append(f"should go: {lead:+d}, at {spot}, {t}s {c}")
    # Far from the end zone in the last minute, a team that's behind can only want more time. Close
    # in it can want less: scoring early leaves the other team time to answer.
    behind = m.first_down[1:61, 49:, ..., :LEADS]
    drop = np.maximum.accumulate(behind, 0) - behind
    if drop.max() > 0.005:
        t, y, a, b, d = np.unravel_index(drop.argmax(), drop.shape)
        found.append(f"more time hurts by {100 * drop.max():.1f} points: {d - LEADS:+d}, "
                     f"{y + 50} yards out, {t + 1}s, timeouts {a} and {b}")  # fmt: skip
    return found


def build(last: int) -> Endgame:
    plays = load_plays(RAW, tuple(dict.fromkeys([*fourth_data.EXTRA, *endgame.EXTRA])))
    old = plays.filter(pl.col("season") <= last)
    t = build_tables(old)
    return endgame.fit(
        endgame.late_plays(old), fourth_data.build_tables(old).field_goals,
        Kickoffs.fit(t.kickoffs), fit_tries(t.tries), last, choices=True,
    )  # fmt: skip


if __name__ == "__main__":
    model = build(int(sys.argv[1]) if len(sys.argv) > 1 else 2009)
    assert model.first_down.shape[1] == FIELD
    print("\n".join(problems(model)[:25]) or "every settled spot is right")
    print("4th down, one timeout each, even teams: go / field goal / punt")
    for lead in (0, -1, -3, -4, -6, -7, 1, 3, 4):
        for spot, to_go in ((3, 3), (20, 2), (35, 4)):
            row = [f"{lead:+d} at {spot}, {to_go} to go"]
            for t in (10, 30, 60, 120):
                c = choices(model, t, spot, to_go, lead, 1, 1)
                row.append(f"{t}s " + "/".join(f"{100 * v:.0f}" for v in c.values()))
            print(" | ".join(row))
