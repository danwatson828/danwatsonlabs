"""What a team has by playing on, against a touchdown now, on made-up plays."""

import numpy as np
import pytest

from nfl.endgame import FIELD, GAINS, LEADS, NEAR, Plays
from nfl.no_score import Recorder, pack
from nfl.wp.kickoff import Spread


def _plays(gain: int, stops: bool) -> Plays:
    hit, none = np.zeros(len(GAINS), np.float32), np.zeros(len(GAINS), np.float32)
    hit[GAINS.index(gain)] = 1
    return Plays(hit if stops else none, none if stops else hit, 0, 0)


@pytest.fixture(scope="module")
def sure():
    """Kicks never miss, and every attack gains 20 yards, so whoever has the ball last wins."""
    attack = _plays(20, True)
    table = {(n, d, z): attack for n in ("touchdown", "field_goal") for d in ("early", "fourth")
             for z in NEAR}  # fmt: skip
    table |= {"heave": attack, "run": _plays(0, False)}
    kick = Spread(np.array([0]), np.array([75.0]), np.array([0.0]), np.ones(1))
    return Recorder(table, np.ones(FIELD, np.float32), kick, kick, 1.0, 0.5).solve(60)


def test_waiting_wins_when_a_quick_touchdown_gives_the_ball_back_in_time(sure):
    # Down 2 at the 5 with 40 seconds and no timeouts to stop the clock: run it out, then kick.
    assert sure.on(40, 1, 5, 1, 0, -2) == pytest.approx(1)
    assert sure.score(40, 1, 0, -2) < 1


def test_with_no_time_left_to_answer_a_touchdown_wins(sure):
    assert sure.score(5, 1, 3, -2) == 1


def test_waiting_is_never_worse_than_an_attack_that_must_score(sure):
    for t in (20, 40, 60):
        assert sure.on(t, 1, 5, 1, 3, 0) >= sure.score(t, 1, 3, 0) - 1e-6


def test_the_file_counts_refits_that_favor_waiting():
    shape = (2, 3, 3, 4, 10, 23)
    ours = np.full(shape, 0.9)
    wait, score = np.full(shape, 0.5), np.full(shape, 0.5)
    wait[0], score[1] = 0.6, 0.6
    out = pack(ours, np.stack([wait, wait, score]))
    assert set(out["agree"]) == {2} and out["refits"] == 3
    assert len(out["play"]) == 3 * 3 * 4 * 10 * 23 and len(out["touchdown"]) == 3 * 4 * 23
    assert LEADS == 11
