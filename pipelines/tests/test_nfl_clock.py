"""What each choice is worth with the clock running, on made-up plays, and third-down rates."""

import numpy as np
import polars as pl
import pytest

from nfl.clock import CHOICES, NEXT, SPOTS, Recorder, pack
from nfl.endgame import FIELD, GAINS, LEADS, NEAR, Plays
from nfl.third_down import Rates, next_snap
from nfl.wp.kickoff import Spread


def _plays(gain: int, stops: bool) -> Plays:
    hit, none = np.zeros(len(GAINS), np.float32), np.zeros(len(GAINS), np.float32)
    hit[GAINS.index(gain)] = 1
    return Plays(hit if stops else none, none if stops else hit, 0, 0)


@pytest.fixture(scope="module")
def sure():
    """Kicks never miss inside the 30, and every attack gains 20 and stops the clock."""
    attack = _plays(20, True)
    table = {(n, d, z): attack for n in ("touchdown", "field_goal") for d in ("early", "fourth")
             for z in NEAR}  # fmt: skip
    table |= {"heave": attack, "run": _plays(0, False)}
    kick = Spread(np.array([0]), np.array([75.0]), np.array([0.0]), np.ones(1))
    make = np.where(np.arange(1, FIELD + 1) <= 30, 1, 0).astype(np.float32)
    return Recorder(table, make, kick, kick, 1.0, 0.5).solve(40)


def _at(m, choice: str, seconds: int, spot: int, timeouts: int, lead: int) -> float:
    at = CHOICES.index(choice), seconds - 1, NEXT.index((2, 10)), SPOTS.index(spot)
    return float(m.running[(*at, timeouts, 0, lead + LEADS)])


def test_a_timeout_wins_when_there_is_no_time_to_hurry_or_spike(sure):
    assert _at(sure, "timeout", 8, 30, 1, -2) == pytest.approx(1)
    assert _at(sure, "hurry", 8, 30, 1, -2) == 0
    assert _at(sure, "spike", 8, 30, 1, -2) == 0


def test_a_spike_saves_the_kick_when_the_timeouts_are_gone(sure):
    assert _at(sure, "timeout", 20, 30, 0, -2) == 0
    assert _at(sure, "spike", 20, 30, 0, -2) == pytest.approx(1)


def test_the_file_keeps_the_best_choice_and_its_lead():
    ours = np.array([0.5, 0.62, 0.6, 0.1]).reshape(4, 1)
    refits = np.stack([ours, ours, ours[::-1]])
    out = pack(ours, refits)
    assert (out["best"], out["chance"], out["gap"], out["agree"]) == ([1], [620], [20], [2])


def test_the_warning_stops_the_clock_before_the_next_snap():
    assert next_snap(np.array([150.0, 126.0, 120.0, 30.0])).tolist() == [120, 120, 76, 0]


def test_rates_count_turnovers_apart_from_failures():
    rows = pl.DataFrame({
        "ydstogo": [1, 1, 10, 10], "converted": [True, True, False, False],
        "lost": [False, False, False, True], "stopped": [False, True, True, False],
        "gain": [3, 5, 0, 0],
    })  # fmt: skip
    found = Rates.fit(rows, np.ones(4))
    assert found.lost == 0.25 and found.fail_stops == 1 and found.convert_stops == 0.5
    assert found.gain == 3 and found.converts(1) > found.converts(10)
