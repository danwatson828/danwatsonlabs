"""Coach grading rules (docs/nfl/methodology.md, section 7), on made-up numbers."""

import json

import numpy as np
import polars as pl
import pytest

from nfl.coaches import scoring
from nfl.coaches.report import EVAL, next_score_wins
from nfl.coaches.states import FITTED_THROUGH, LAST_SEASON, folds, one_person
from nfl.fourth.punt import nearest
from nfl.wp.engine import MODEL

GO, KICK, PUNT = range(3)
NAN = np.nan


def test_value_over_average_is_the_choice_less_the_usual_mix():
    # "value over average = V(chosen) − Σ (how often the league picks each option) × V(option)"
    values = np.array([[0.50, 0.46, 0.44]])
    usual = np.array([[0.25, 0.25, 0.50]])
    average = 0.25 * 0.50 + 0.25 * 0.46 + 0.50 * 0.44
    for choice, value in enumerate(values[0]):
        got = scoring.over_average(values, usual, np.array([choice]))
        assert got[0] == pytest.approx(value - average)


def test_the_usual_mix_scores_zero():
    # "Average is zero by construction."
    values, usual = np.array([[0.5, 0.4, 0.45]] * 3), np.array([[0.2, 0.3, 0.5]] * 3)
    each = scoring.over_average(values, usual, np.arange(3))
    assert each @ usual[0] == pytest.approx(0)


def test_a_kick_that_isnt_legal_takes_no_share():
    values = np.array([[0.50, NAN, 0.40]])
    got = scoring.over_average(values, np.array([[0.3, 0.4, 0.3]]), np.array([GO]))
    assert got[0] == pytest.approx(0.05)


def test_luck_is_what_happened_less_what_was_expected():
    # "Win probability after the play minus V(chosen)." A good call can be unlucky.
    values = np.array([[0.50, 0.46, 0.44], [0.50, 0.46, 0.44]])
    got = scoring.luck(np.array([0.30, 0.62]), values, np.array([GO, GO]))
    assert got == pytest.approx([-0.20, 0.12])
    assert scoring.given_up(values, np.array([GO, PUNT])) == pytest.approx([0, 0.06])


def test_small_go_edges_become_ties():
    values = np.array([[0.51, 0.50, 0.48], [0.55, 0.50, 0.48], [0.40, 0.50, 0.48]])
    got = scoring.without_small_edges(values)
    assert got[:, GO] == pytest.approx([0.50, 0.55, 0.40])


def test_every_go_lead_can_be_halved():
    # methodology, "How much depends on small go edges": the third check
    values = np.array([[0.54, 0.50, 0.45], [0.40, 0.45, np.nan]])
    assert scoring.with_half_edges(values)[:, GO] == pytest.approx([0.52, 0.40])


def test_shrinkage_follows_the_formula():
    # "w = skill variance ÷ (skill variance + noise variance ÷ number of decisions)"
    spread = scoring.Spread(skill=1e-6, noise=1e-4)
    assert spread.weight(np.array([100, 300])) == pytest.approx([0.5, 0.75])
    # "A type with no repeatable skill contributes close to zero rather than noise."
    assert scoring.Spread(0.0, 1e-4).weight(np.array([500])) == [0]


def league(seed: int, skill: float, coaches=150, seasons=6, games=17, per_game=8, noise=0.02):
    """A made-up league: game sums for coaches whose true skill is known."""
    rng = np.random.default_rng(seed)
    true = rng.normal(0, skill, coaches)
    shape = (coaches, seasons, games)
    sums = true[:, None, None] * per_game + rng.normal(0, noise * per_game**0.5, shape)
    return true, sums, per_game


def fitted(sums, per_game):
    coaches, seasons, games = sums.shape
    season = sums.sum(2) / (games * per_game)
    first, second = season[:, :-1].ravel(), season[:, 1:].ravel()
    who = np.repeat(np.arange(coaches), seasons - 1)
    group = np.repeat(np.arange(coaches * seasons), games)
    noise = scoring.noise_variance(sums.ravel(), np.full(sums.size, per_game), group)
    return scoring.Spread(scoring.skill_variance(first, second), noise), (first, second, who)


def test_the_two_variances_are_recovered():
    _, sums, per_game = league(1, skill=0.003, coaches=600)
    spread, _ = fitted(sums, per_game)
    assert spread.noise == pytest.approx(0.02**2, rel=0.05)
    assert spread.skill == pytest.approx(0.003**2, rel=0.25)


def test_the_repeat_rule():
    # "Repeats: show ranks. Range includes zero: no ranks."
    _, sums, per_game = league(2, skill=0.003)
    assert scoring.repeats(*fitted(sums, per_game)[1]).passes
    _, sums, per_game = league(3, skill=0.0)
    assert not scoring.repeats(*fitted(sums, per_game)[1]).passes


def test_ranges_hold_true_skill_nine_times_in_ten():
    held = []
    for seed in range(12):
        true, sums, per_game = league(seed, skill=0.002, seasons=2)
        spread, _ = fitted(sums, per_game)
        n = np.full(len(true), sums[0].size * per_game)
        raw = sums.sum((1, 2)) / n
        shrunk = spread.weight(n) * raw
        draws = scoring.likely(shrunk, spread.doubt(n), np.zeros((1, len(true))))
        low, high = scoring.ends(draws)
        held.append(((low <= true) & (true <= high)).mean())
    assert np.mean(held) == pytest.approx(0.9, abs=0.03)


def test_ranks_and_comparing_two_rankings():
    assert scoring.ranks(np.array([0.1, 0.5, 0.3])).tolist() == [3, 1, 2]
    assert scoring.ranks(np.array([[1.0, 2.0], [2.0, 1.0]])).tolist() == [[2, 1], [1, 2]]
    score = np.arange(40.0)
    same = scoring.compare(score, score * 2)
    assert same.correlation == pytest.approx(1) and same.kept == 10 and not same.depends
    assert scoring.compare(score, -score).depends


def test_every_season_is_dealt_evenly_and_the_same_way_each_time():
    games = pl.DataFrame({"game_id": [f"{s}_{i}" for s in (2000, 2001) for i in range(50)],
                          "season": [s for s in (2000, 2001) for _ in range(50)]})  # fmt: skip
    dealt = games.join(folds(games.sample(fraction=1, shuffle=True)), on="game_id")
    assert set(dealt.group_by("season", "fold").len()["len"]) == {10}
    assert dealt.equals(games.join(folds(games), on="game_id"))


def test_two_coaches_called_jim_mora_are_told_apart():
    rows = pl.DataFrame({"coach": ["Jim Mora", "Jim Mora", "Jim Mora", "Andy Reid"],
                         "team": ["IND", "ATL", "SEA", "KC"]})  # fmt: skip
    names = rows.select(one_person("coach", "team")).to_series().to_list()
    assert names == ["Jim E. Mora", "Jim L. Mora", "Jim L. Mora", "Andy Reid"]


def test_a_past_season_uses_the_seasons_nearest_to_it():
    # "Past decisions are graded under their own season's rules and rates."
    seasons = list(range(1999, 2026))
    assert sorted(nearest(seasons, 2010)[:4]) == [2009, 2010, 2011, 2012]
    assert sorted(nearest(seasons, 1999)[:4]) == [1999, 2000, 2001, 2002]
    assert sorted(nearest(seasons)[:4]) == [2022, 2023, 2024, 2025]


def test_the_average_decision_scores_zero_in_every_season():
    """Methodology section 7: average is zero by construction."""
    over, group = np.array([1.0, 3.0, -2.0, np.nan]), np.array([0, 0, 1, 1])
    got = scoring.centred(over, group, np.ones(4, bool))
    assert got.tolist()[:3] == [-1.0, 1.0, 0.0]
    assert np.isnan(got[3])  # a refit that saw the game stays blank


def test_calls_that_dont_count_dont_move_the_average():
    over, group = np.array([1.0, 3.0, 50.0]), np.zeros(3, int)
    got = scoring.centred(over, group, np.array([True, True, False]))
    assert got.tolist()[:2] == [-1.0, 1.0]


# --- The committed grades -------------------------------------------------------------------------

BOARD = json.loads((MODEL.parent / "gamecall/coaches/all.json").read_text())


def studied(name: str) -> int:
    """Graded decisions in the seasons docs/evals covers, without the one being played."""
    rows = json.loads((MODEL.parent / f"gamecall/coaches/{name}.json").read_text())
    rows = rows if isinstance(rows, list) else rows["league"]
    return sum(s["n"] for s in rows if s["season"] <= FITTED_THROUGH)


def test_the_committed_grades_leave_the_sealed_season_out():
    assert BOARD["through"] == LAST_SEASON
    assert max(c["years"][1] for c in BOARD["careers"]) == LAST_SEASON
    assert [s["season"] for s in BOARD["league"]] == list(range(1999, LAST_SEASON + 1))


def test_the_committed_grades_hold_together():
    careers, checks = BOARD["careers"], json.loads(EVAL.read_text())
    assert sum(c["n"] for c in careers) == BOARD["decisions"]
    assert studied("all-seasons") == checks["decisions"]
    assert BOARD["ranks"] == checks["repeats"]["over/all"]["next_season"]["passes"]
    for c in careers + BOARD["teams"]:
        assert c["low"] <= c["score"] <= c["high"]
        assert c["clear_right"] <= c["clear"] <= c["n"]
        ranked = BOARD["ranks"] and c["n"] >= scoring.RANKED_FROM
        assert (c["rank"] is not None) == ranked
        if ranked:
            assert c["rank_low"] <= c["rank"] <= c["rank_high"]


def test_calls_with_no_verdict_arent_graded():
    """Dan, 2026-12-30: leave them out. The labels are the app's, so a call that gets one counts."""
    labels = json.loads(EVAL.read_text())["labels"]
    assert labels["none"] > 0
    assert studied("all-seasons") == labels["clear"] + labels["close"]
    assert studied("all") == sum(labels.values())


def test_overtime_calls_count_only_once_the_next_score_wins():
    report = json.loads((EVAL.parent / "nfl-overtime-ranges.json").read_text())
    assert report["labels"] == {
        "next_score_wins": True, "field_goal_counts": False, "touchdown_needed": False
    }  # fmt: skip
    assert next_score_wins("any_score", 1, 0)  # sudden death, until 2011
    assert not next_score_wins("fg_answer", 1, 0)
    assert not next_score_wins("both_possess", 1, 0)
    assert next_score_wins("both_possess", 2, 0)  # nobody scored first
    assert not next_score_wins("fg_answer", 2, -3)
    assert next_score_wins("fg_answer", 3, 0)


def test_every_coach_has_a_page():
    pages = {p.stem for p in (MODEL.parent / "gamecall/coaches/coach").glob("*.json")}
    assert pages == {c["id"] for c in BOARD["careers"]}


def test_a_fixed_amount_off_going_touches_only_fourth_downs():
    from nfl.coaches import checks

    values = np.array([[0.5, 0.4, 0.3], [0.6, 0.5, np.nan]])
    less = checks.less_for_going(values, np.array([True, False]), 2)
    assert less[0].tolist() == pytest.approx([0.48, 0.4, 0.3])
    assert less[1, 0] == 0.6


def test_a_difference_between_picked_spots_is_found_and_has_a_range():
    from nfl.coaches import checks

    rows = pl.DataFrame({
        "game_id": [f"g{i % 100}" for i in range(4000)],
        "success": [i % 10 < (6 if i % 2 else 5) for i in range(4000)], "expected": 0.5,
    })  # fmt: skip
    r = checks.difference(rows, pl.Series([i % 2 == 1 for i in range(4000)]))
    rate = [np.mean([i % 10 < cut for i in range(4000) if i % 2 == odd]) for odd, cut in
            ((1, 6), (0, 5))]  # fmt: skip
    assert r["change"] == pytest.approx(100 * (rate[0] - rate[1]))
    assert r["low"] <= r["change"] <= r["high"] and r["attempts"] == [2000, 2000]
