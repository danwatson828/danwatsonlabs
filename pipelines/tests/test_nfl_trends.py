"""Team seasons and league trends, from the committed coach and game files."""

import json

import pytest

from nfl import trends
from nfl.coaches.scoring import Spread

SPREAD = Spread(skill=1.6e-7, noise=4.6e-5)


def season(**changes) -> dict:
    counts = dict.fromkeys(trends.SUMS, 1)
    return counts | {
        "n": 160, "fourths": 120, "fourth": 3.0, "tries": 0.0, "score": 3.0, "low": -4.0,
        "high": 10.0, "luck": 5.0, "luck_low": 0.0, "luck_high": 9.0, "luck_chance": 30.0,
    } | changes  # fmt: skip


def test_one_coach_all_season_is_the_teams_season():
    out = trends.together([season()], SPREAD)
    assert (out["score"], out["low"], out["high"]) == (3.0, -4.0, 10.0)


def test_half_seasons_add_up_to_a_whole_one():
    """Shrinking twice as hard on half the calls has to come out in the sum."""
    n, raw = 120, 9.0
    parts = [season(n=80, fourths=60, fourth=raw / 2 * float(SPREAD.weight(60))) for _ in range(2)]
    assert trends.together(parts, SPREAD)["score"] == pytest.approx(raw * SPREAD.weight(n))


def test_the_committed_file_is_up_to_date():
    """`build` itself stops if teams or the league disagree with the coach files."""
    body, _ = trends.build()
    saved = json.loads(trends.OUT.read_text())
    again = "run `uv run python -m nfl.trends` after rebuilding coach or game files"
    assert max(s["season"] for t in saved["teams"] for s in t["seasons"]) == trends.LAST_SEASON, (
        again
    )
    for mine, theirs in zip(body["teams"], saved["teams"], strict=True):
        assert mine["team"] == theirs["team"], again
        for a, b in zip(mine["seasons"], theirs["seasons"], strict=True):
            assert (a["season"], a["n"], a["clear_right"], a["coaches"]) == (
                b["season"], b["n"], b["clear_right"], b["coaches"]), again  # fmt: skip
            assert a["score"] == pytest.approx(b["score"], abs=0.02), again
    for mine, theirs in zip(body["league"], saved["league"], strict=True):
        assert mine["go"] == pytest.approx(theirs["go"], abs=0.02), again
        assert mine["gave_up"] == pytest.approx(theirs["gave_up"], abs=0.02), again
