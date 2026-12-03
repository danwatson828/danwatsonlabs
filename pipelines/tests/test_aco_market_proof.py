"""The rules in docs/methods/aco-market.md, on synthetic ACOs where the truth is known."""

import numpy as np
import polars as pl
import pytest

from aco import market_proof as mp
from aco.casemix import COMPOSITION

YEARS = (2022, 2023, 2024)


def world(
    slope=1.0,
    n=330,
    noise=0.06,
    state_only=False,
    only_big=False,
    drift=0.01,
    seed=3,
    composition=0.05,
):
    """ACOs in markets. slope: what a 1% higher market does to an ACO's rate."""
    rng = np.random.default_rng(seed)
    state = rng.integers(0, 12, n)
    state_effect = rng.normal(0, 0.12, 12)[state]
    local = rng.normal(0, 0.12, n)
    base = state_effect if state_only else 0.3 * state_effect + local
    # With only_big, a market is high just because the ACO in it is high.
    own = np.where(rng.random(n) < 0.5, 0.03, 0.4)
    x = rng.normal(0, 1, (n, len(COMPOSITION)))
    quirk = rng.normal(0, 0.12, n)
    rows = []
    for year in YEARS:
        m = base + rng.normal(0, 0.03 if state_only else drift, n)
        if only_big:
            m = rng.normal(0, 0.03, n)
            y = quirk + rng.normal(0, noise, n)
        elif state_only:
            y = slope * state_effect + rng.normal(0, noise, n)
        else:
            y = slope * m + rng.normal(0, noise, n)
        y = y + composition * x[:, 0]
        # The ACO's own people are part of what CMS counts in its counties.
        m = np.log((1 - own) * np.exp(m) + own * np.exp(y))
        y, m = y + 0.02 * (year - 2022), m + 0.02 * (year - 2022)
        rows.append(
            pl.DataFrame(
                {
                    "aco_id": [f"A{i}" for i in range(n)],
                    "performance_year": [year] * n,
                    "y_admissions": np.exp(y) * 250,
                    "n_admissions": [2_000.0] * n,
                    "person_years": 8_000 + 100.0 * (np.arange(n) % 90),
                    "log_hcc": [0.0] * n,
                    "market_admissions": np.exp(m) * 220,
                    "covered_admissions": [0.97] * n,
                    "own_share": own,
                    "state_shares": [[{"state": f"S{s}", "share": 1.0}] for s in state],
                    **{c: x[:, j] for j, c in enumerate(COMPOSITION)},
                }
            )
        )
    return pl.concat(rows)


def verdict(**kw):
    return mp.study(world(**kw), "admissions")


def test_a_real_local_market_passes_every_rule():
    out = verdict()
    assert out["rules"] == dict.fromkeys(out["rules"], True)
    assert out["shown"] and out["may_split"] and out["may_lag"]


def test_the_slope_is_recovered():
    out = verdict()
    assert out["slope"]["estimate"] == pytest.approx(1.0, abs=0.1)


@pytest.mark.parametrize("truth", [1.0, 0.7, 0.4])
def test_taking_the_aco_out_of_its_market_recovers_the_true_slope(truth):
    # Its own people inflate the plain slope, more so when the true one is small.
    out = verdict(slope=truth)
    assert out["slope_without_itself"]["estimate"] == pytest.approx(truth, abs=0.06)
    assert out["slope"]["estimate"] >= truth - 0.05


def test_the_cost_score_check_is_about_sickness_not_the_market():
    # Where the market is only sickness the cost score already measures, nothing is left.
    d = world()
    sick = d.with_columns(pl.col("market_admissions").log().alias("log_hcc"))
    assert not mp.study(sick, "admissions")["added_rules"]["beyond_cost_score"]


def test_a_market_that_explains_nothing_adds_nothing():
    out = verdict(slope=0.0)
    assert not out["rules"]["adds_something"]
    assert not out["shown"]


def test_a_market_that_is_only_the_acos_own_shadow_fails():
    out = verdict(only_big=True)
    assert out["rules"]["adds_something"]
    assert not out["rules"]["not_its_own_shadow"]
    assert not out["shown"]


def test_a_state_effect_is_not_called_local():
    # Rule 5 alone is fooled: the ACO's own people leak into its market and look local.
    out = verdict(state_only=True)
    assert out["rules"]["local_not_just_state"]
    assert not out["added_rules"]["local_without_itself"]
    assert not out["shown"]


def test_half_a_gap_moving_with_the_market_is_shown_but_not_split():
    out = verdict(slope=0.5)
    assert out["shown"]
    assert not out["may_split"]


def test_a_market_that_jumps_around_cannot_stand_in_for_next_years():
    assert not verdict(drift=0.2)["may_lag"]


def test_placebo_reports_the_worst_shuffle():
    p = verdict()["placebo"]
    assert len(p["gains"]) == mp.SHUFFLES
    assert p["worst"] == max(p["gains"])


def test_low_coverage_rows_are_left_out():
    d = world()
    some = pl.when(pl.col("aco_id") == "A0").then(0.5).otherwise(pl.col("covered_admissions"))
    out = mp.study(d.with_columns(some.alias("covered_admissions")), "admissions")
    assert out["n"] == d.height - 3
    assert out["not_covered"] == 3


def test_national_trend_earns_no_credit():
    # Everything rising together is removed with each year's mean.
    out = verdict(slope=0.0, drift=0.0)
    assert max(v["gain"] for v in out["by_year"].values()) < 0.05


def test_every_number_is_json_safe():
    import json

    json.dumps(verdict(), allow_nan=False)
