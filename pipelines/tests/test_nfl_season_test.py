"""The one-time 2026 test: its rules, and what stops it running early or twice."""

import hashlib
import inspect
import json

import polars as pl
import pytest

from nfl import season_test
from nfl.season_plan import OUT
from nfl.wp import data

PLAN = OUT.with_suffix(".md")


@pytest.mark.parametrize(
    ("low", "high", "as_good", "worse"),
    [
        (-0.0010, 0.0029, True, False),
        (0.0002, 0.0029, True, True),  # "Both can be true, and then we say so."
        (0.0002, 0.0045, False, True),
        (-0.0010, 0.0030, False, False),  # "Otherwise: can't tell"
    ],
)
def test_as_accurate(low, high, as_good, worse):
    assert season_test.as_accurate(low, high) == {"as_good": as_good, "worse": worse}


def test_chances_right():
    assert season_test.chances_right(3.0, 3.1) == "no problem found"
    assert season_test.chances_right(3.1, 3.1) == "a problem"


@pytest.mark.parametrize(
    ("low", "high", "said"),
    [
        (0.1, 5.0, "still open"),
        (-1.0, 3.0, "closed"),
        (-1.0, 3.1, "can't tell"),
        (-4.0, -1.0, "can't tell"),
    ],
)
def test_still_high(low, high, said):
    assert season_test.still_high(low, high) == said


def schedule(games: int, unplayed: int = 0) -> pl.DataFrame:
    return pl.DataFrame({
        "game_id": [f"2026_{i}" for i in range(games)], "season": [2026] * games,
        "game_type": ["REG"] * games,
        "home_score": [None if i < unplayed else 20 for i in range(games)],
    })  # fmt: skip


def test_it_waits_for_the_last_game():
    whole = schedule(272)
    ids = set(whole["game_id"])
    season_test.check_season(whole, ids)
    for games, played in (
        (schedule(272, unplayed=1), ids),
        (whole, ids - {"2026_5"}),  # a result, but no plays yet
        (schedule(200), ids),
    ):
        with pytest.raises(season_test.NotReady):
            season_test.check_season(games, played)


def test_it_runs_once(monkeypatch, tmp_path):
    done = tmp_path / "results.json"
    done.write_text("{}")
    monkeypatch.setattr(data, "RESULTS", done)
    with pytest.raises(season_test.NotReady, match="has been scored"):
        season_test.open_season()


def test_the_season_is_shown_only_after_its_test():
    assert (2026 if data.RESULTS.exists() else 2025) == data.SHOWN_THROUGH
    later = pl.DataFrame({"season": [data.SHOWN_THROUGH + 1]})
    with pytest.raises(data.SealedSeason):
        data.check_shown(later)


def test_the_scoring_code_is_the_one_in_the_plan():
    """Set before the season was opened. Until then a change needs a line in the plan; after that
    this file doesn't change."""
    now = hashlib.sha256(inspect.getsource(season_test).encode()).hexdigest()
    lines = [r for r in PLAN.read_text().splitlines() if "`pipelines/nfl/season_test.py`" in r]
    assert now in lines[-1], f"season_test.py changed: add a line to {PLAN.name} saying why"


def test_the_published_verdicts_follow_from_the_published_numbers():
    if not data.RESULTS.exists():
        pytest.skip("not opened yet")
    found = json.loads(data.RESULTS.read_text())
    gap, error = found["winning"]["accuracy"], found["winning"]["calibration"]
    went = found["conversions"]
    assert gap["verdict"] == season_test.as_accurate(gap["gap"]["low"], gap["gap"]["high"])
    assert error["verdict"] == season_test.chances_right(error["error"], error["limit"])
    assert went["verdict"] == season_test.still_high(went["gap"]["low"], went["gap"]["high"])
