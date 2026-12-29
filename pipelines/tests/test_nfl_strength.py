"""What the strength test may know before a play: earlier games, and earlier plays today."""

import polars as pl
import pytest

from nfl import strength


def _plays(gains: list[tuple[str, str, str, int]]) -> pl.DataFrame:
    """First and 10 every time. Each entry is game, offense, defense, yards."""
    return pl.DataFrame(
        {
            "game_id": [g for g, *_ in gains],
            "play_id": [float(i) for i in range(len(gains))],
            "season": [2020 if g == "g1" else 2021 for g, *_ in gains],
            "posteam": [o for _, o, *_ in gains],
            "defteam": [d for *_, d, _ in gains],
            "down": 1.0,
            "ydstogo": 10.0,
            "yards_gained": [float(y) for *_, y in gains],
            "rush_attempt": 1.0,
            "pass_attempt": 0.0,
            **{c: 0.0 for c in ("qb_kneel", "qb_spike", "interception", "fumble_lost")},
        }
    )


def test_a_play_never_sees_its_own_result_or_later_ones():
    order = {"g1": 0, "g2": 1}
    start = [("g1", "A", "B", 9)] * 30 + [("g1", "B", "A", 0)] * 30
    second = [("g2", "A", "B", 9), ("g2", "A", "B", 9), ("g2", "A", "B", 0)]
    known = strength.features(_plays(start + second), order).sort("play_id")
    first_game, g2 = known.filter(game_id="g1"), known.filter(game_id="g2")
    assert (first_game["offense"] == 0).all()  # no earlier games to go on
    assert g2["offense"][0] > 0 and g2["defense"][0] > 0  # B gave up those plays
    assert g2["today"][0] == 0  # nothing has happened yet
    assert g2["today"][1] > 0
    changed = [*second[:2], ("g2", "A", "B", 99)]
    again = strength.features(_plays(start + changed), order).sort("play_id").filter(game_id="g2")
    assert again.equals(g2)


def test_success_depends_on_the_down():
    plays = _plays([("g", "A", "B", 4), ("g", "A", "B", 3), ("g", "A", "B", 5), ("g", "A", "B", 9)])
    plays = plays.with_columns(down=pl.Series([1.0, 1.0, 2.0, 3.0]))
    assert strength.successes(plays)["good"].to_list() == pytest.approx([1, 0, 0, 0])
