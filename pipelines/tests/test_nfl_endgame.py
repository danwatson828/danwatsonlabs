"""The last two minutes, on made-up plays simple enough to work out by hand."""

import numpy as np
import pytest

from nfl.endgame import FIELD, GAINS, LEADS, NEAR, Plays, Solver, at, mixed, settled, theirs, weight
from nfl.late_final import verdict
from nfl.late_ranges import kind_of
from nfl.wp.kickoff import Spread


def plays(gain: int, chance: float = 1.0, stops: bool = True) -> Plays:
    """Gains that many yards this often. Otherwise the ball is lost."""
    hit = np.zeros(len(GAINS), np.float32)
    hit[GAINS.index(gain)] = chance
    none = np.zeros_like(hit)
    return Plays(hit if stops else none, none if stops else hit, 1 - chance, 0)


def solve(attack: Plays, make: float, seconds: int = 12):
    table = {(n, d, z): attack for n in ("touchdown", "field_goal") for d in ("early", "fourth")
             for z in NEAR}  # fmt: skip
    table |= {"heave": attack, "run": plays(0, stops=False)}
    kick = Spread(np.array([0]), np.array([75.0]), np.array([0.0]), np.ones(1))
    odds = np.full(FIELD, make, np.float32)
    return Solver(table, odds, kick, kick, 1.0, 0.5, choices=True).solve(seconds)


@pytest.fixture(scope="module")
def kickers():
    return solve(plays(0), make=0.9)


def test_the_clock_at_zero_is_the_final_score(kickers):
    assert kickers.first_down[0, 30, 0, 0].tolist() == settled().tolist()


def test_a_field_goal_wins_a_tie_and_ties_a_game_down_three(kickers):
    first = kickers.first_down[3, 30, 0, 0]  # time for one snap
    assert first[LEADS] == pytest.approx(0.9 + 0.1 * 0.5)
    assert first[LEADS - 2] == pytest.approx(0.9)
    assert first[LEADS - 3] == pytest.approx(0.45)
    assert first[LEADS - 4] == 0


def test_down_six_a_touchdown_and_the_kick_win_but_down_seven_they_tie():
    m = solve(plays(20, 0.4), make=0.9)
    first = m.first_down[3, 19, 0, 0]
    assert first[LEADS - 6] == pytest.approx(0.4)
    assert first[LEADS - 7] == pytest.approx(0.2)
    # Down 8 it takes the two-point try, then overtime.
    assert first[LEADS - 8] == pytest.approx(0.4 * 0.5 * 0.5)


def test_the_choices_on_fourth_down_differ_by_need():
    m = solve(plays(20, 0.4), make=0.9)

    def best(lead):
        values = {c: v[3, 4, 19, 0, 0, lead + LEADS] for c, v in m.fourth.items()}
        return max(values, key=values.get)

    assert [best(d) for d in (0, -1, -3, -4, -6)] == ["field_goal"] * 3 + ["go"] * 2


def test_a_timeout_never_hurts_its_owner():
    m = solve(plays(5, 0.9, stops=False), make=0.5, seconds=40)
    assert (np.diff(m.first_down, axis=2) >= -1e-5).all()
    assert (np.diff(m.first_down, axis=3) <= 1e-5).all()


def test_the_other_side_sees_the_mirror_image():
    value = np.random.default_rng(1).random((4, 4, 2 * LEADS + 1))
    assert theirs(value)[1, 2, LEADS + 3] == pytest.approx(1 - value[2, 1, LEADS - 3])
    assert theirs(theirs(value)) == pytest.approx(value)


def test_leads_past_the_edge_are_settled():
    value = np.full(2 * LEADS + 1, 0.5)
    assert at(value, 3)[-1] == 1 and at(value, -3)[0] == 0 and at(value, 3)[0] == 0.5


def test_the_mix_is_used_only_late_in_one_score_games_still_in_doubt():
    def used(**change):
        s = {"first_half": 0, "half_seconds": 60, "score_diff": -3, "yards_to_goal": 40,
             "timeouts": 1, "opponent_timeouts": 1} | change  # fmt: skip
        return bool(mixed({k: np.array([float(v)]) for k, v in s.items()})[0])

    assert used() and used(half_seconds=120) and used(score_diff=-8)
    assert not used(half_seconds=121) and not used(half_seconds=0)
    assert not used(first_half=1) and not used(score_diff=-9)
    # Up 3 with 60 seconds left, kneeling wins unless the other team can stop the clock enough.
    assert not used(score_diff=3)
    assert used(score_diff=3, opponent_timeouts=3)


def test_the_mix_comes_in_gradually():
    share = weight(np.array([120.0, 105.0, 90.0, 5.0]))
    assert share.tolist() == [0, 0.25, 0.5, 0.5]


def test_late_spots_are_sorted_by_what_the_team_needs():
    kinds = [kind_of({"kind": "fourth_down", "score_diff": d}) for d in (3, 0, -1, -3, -4, -8)]
    assert kinds == ["tied or ahead"] * 2 + ["down 1 to 3"] * 2 + ["down 4 to 8"] * 2
    assert kind_of({"kind": "touchdown", "score_diff": -1}) == "tries"


def test_a_kind_of_late_spot_needs_every_rule():
    good = {"held": 0.89, "high": 0.93}
    usual = {"gaps": good, "wins": good, "right_when_clear": 0.97}
    assert all(verdict(usual, usual).values())
    short = {"held": 0.879, "high": 0.93}
    assert not verdict(usual | {"gaps": short}, usual)["gaps"]
    assert all(verdict(usual, usual | {"gaps": short}).values())
    assert not verdict(usual, usual | {"wins": {"held": 0.8, "high": 0.87}})["sharper"]
    assert not verdict(usual | {"right_when_clear": None}, usual)["right"]
