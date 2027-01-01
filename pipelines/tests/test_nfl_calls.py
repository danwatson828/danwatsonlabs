"""The best and worst calls: the arithmetic, and that every listed one is a real, clear call."""

import gzip
import json

import numpy as np
import pytest

from nfl import calls
from nfl.coaches.states import LAST_SEASON
from nfl.ranges import app_margin


def test_a_gap_is_against_the_best_other_option():
    main = np.array([[0.5, 0.4, 0.3], [0.5, 0.4, 0.3], [0.5, np.nan, 0.3]])
    assert calls.gaps(main, np.array([0, 2, 0])) == pytest.approx([0.1, -0.2, 0.2])


def test_a_range_is_for_the_pair_that_makes_the_gap():
    main = np.array([0.60, 0.50, 0.30])
    refits = main + np.random.default_rng(0).normal(0, 0.002, (40, 3))
    for chosen, gap in ((0, 0.10), (1, 0.10), (2, 0.30)):
        sure, low, high = calls.gap_range(main, refits, chosen, 0)
        assert sure and low < gap < high


@pytest.fixture(scope="module")
def games() -> dict:
    found = {}
    for path in calls.GAMES.glob("*.json.gz"):
        for g in json.loads(gzip.decompress(path.read_bytes()))["games"]:
            for at, made in g["decisions"].items():
                found[g["id"], made[-1]] = (g["plays"][int(at)], made)
    return found


@pytest.mark.parametrize("name", ["costly", "smart"])
def test_every_listed_call_matches_its_game(games, name):
    body = json.loads((calls.OUT / f"{name}.json").read_text())
    rows = [dict(zip(body["columns"], r, strict=True)) for r in body["rows"]]
    assert [r["gap"] for r in rows] == sorted((r["gap"] for r in rows), reverse=True)
    again = "run `uv run python -m nfl.calls` after rebuilding the past games"
    for r in rows:
        assert int(r["game"][:4]) <= LAST_SEASON
        play, (options, chosen, label, cost, *_) = games[r["game"], r["play"]]
        assert calls.LABELS[label] == "clear", again
        assert r["options"] == options, again
        best = max(v for v in options if v is not None)
        assert (options[chosen] == best) == (name == "smart"), again
        assert abs(cost / 10 - (r["gap"] if name == "costly" else 0)) < 0.11, again
        assert 0 <= r["low"] <= r["gap"] + 0.05 and r["gap"] <= r["high"] + 0.05
        lead = play[3] - play[4] if play[2] else play[4] - play[3]
        kind = "try" if play[5] == 5 else "fourth_down"
        spot = {"quarter": play[0], "seconds_left": play[1], "score_diff": lead}
        assert play[0] <= 4 and app_margin(spot | {"decision_type": kind}) is not None
        assert name == "costly" or r["usual"] <= 50
