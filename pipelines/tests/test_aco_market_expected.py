"""Part 2 of docs/methods/aco-market.md: an expected rate for patients and a market like the ACO's.

Synthetic ACOs where the truth is known. Each rule (E1-E7) has a world that should pass it and one
that should fail it.
"""

import json

import numpy as np
import polars as pl
import pytest

from aco import market_expected as me
from aco.casemix import COMPOSITION

YEARS = (2022, 2023, 2024)


def world(
    n=360,
    slope=0.8,
    noise=0.05,
    drift=0.01,
    bend=0.0,
    spread=0.2,
    seed=5,
    outlier=None,
    year_2025=False,
):
    """ACOs in markets. slope: what a 1% higher market does to an ACO's rate. bend: how much less
    of that high-use markets pass on, which a straight line can't follow.
    """
    rng = np.random.default_rng(seed)
    base = rng.normal(0, spread, n)
    x = rng.normal(0, 1, (n, len(COMPOSITION))) * 0.05 + 0.2
    quirk = rng.normal(0, 0.03, n)
    rows = []
    years = (*YEARS, 2025) if year_2025 else YEARS
    for year in years:
        m = base + rng.normal(0, drift, n)
        effect = np.where(m > 0, (slope - bend) * m, slope * m)
        y = effect + 2.0 * (x[:, 0] - 0.2) + quirk + rng.normal(0, noise, n)
        if outlier is not None:
            y[outlier] += 1.0
        y, m = y + 0.02 * (year - 2022), m + 0.02 * (year - 2022)
        rows.append(
            pl.DataFrame(
                {
                    "aco_id": [f"A{i:03d}" for i in range(n)],
                    "performance_year": [year] * n,
                    "y_admissions": np.exp(y) * 250,
                    # Events, which set the sampling noise: 250 per 1,000 person-years.
                    "n_admissions": (8_000 + 100.0 * (np.arange(n) % 90)) * 0.25,
                    "person_years": 8_000 + 100.0 * (np.arange(n) % 90),
                    "log_hcc": rng.normal(0, 0.01, n),
                    "market_admissions": np.exp(m) * 220,
                    "covered_admissions": [0.97] * n,
                    **{c: x[:, j] for j, c in enumerate(COMPOSITION)},
                }
            )
        )
    return pl.concat(rows)


def lag_of(d: pl.DataFrame, year: int) -> pl.DataFrame:
    """That year's ACO rows with the previous year's market, as PY2025 would have."""
    last = d.filter(pl.col("performance_year") == year - 1).select(
        "aco_id", "market_admissions", "covered_admissions"
    )
    return (
        d.filter(pl.col("performance_year") == year)
        .drop("market_admissions", "covered_admissions")
        .join(last, on="aco_id")
    )


@pytest.fixture(scope="module")
def good():
    d = world()
    return d, me.study(d, "admissions", lag_of(d, 2024))


def test_patients_and_market_that_explain_use_pass_every_rule(good):
    _, out = good
    assert out["rules"] == dict.fromkeys(out["rules"], True)
    assert out["shown"] and out["may_lag"]


def test_the_market_is_read_from_its_slope(good):
    _, out = good
    assert out["market_slope"] == pytest.approx(0.8, abs=0.05)


def test_e1_a_market_that_explains_nothing_does_not_beat_the_mean():
    out = me.study(world(slope=0.0, noise=0.3), "admissions")
    assert not out["rules"]["beats_mean"]
    assert not out["shown"]


def test_e4_a_bend_in_high_use_markets_fails_fairness_by_market():
    out = me.study(world(slope=1.0, bend=0.8, spread=0.5, noise=0.02), "admissions")
    assert not out["rules"]["fair_by_group"]
    assert max(abs(v - 1) for v in out["by_group"]["market"]) > 0.05


def test_e7_a_market_that_jumps_around_cannot_stand_in_for_next_years():
    d = world(drift=0.2)
    out = me.study(d, "admissions", lag_of(d, 2024))
    assert not out["may_lag"]


def test_no_year_old_check_means_no_2025():
    out = me.study(world(), "admissions")
    assert out["year_old"] is None and not out["may_lag"]


def test_an_outlier_is_not_excused_by_its_own_rate():
    """Expected rates come from fits that never saw the ACO, so an outlier stays one."""
    d = world(outlier=7)
    rates = me.expected(d, "admissions")
    got = rates[("A007", 2024)]
    rate = d.filter((pl.col("aco_id") == "A007") & (pl.col("performance_year") == 2024))
    # About e^1 above what it's expected to be.
    assert rate["y_admissions"][0] / got == pytest.approx(np.e, rel=0.15)


def test_expected_rates_are_in_the_measures_own_units(good):
    d, _ = good
    rates = me.expected(d, "admissions")
    here = d.filter(pl.col("performance_year") == 2023)
    actual = here["y_admissions"].to_numpy()
    got = np.array([rates.get((a, 2023), np.nan) for a in here["aco_id"]])
    ok = np.isfinite(got)
    assert ok.mean() > 0.9
    assert np.exp(np.log(actual[ok] / got[ok]).mean()) == pytest.approx(1.0, abs=0.02)


def test_a_market_outside_the_middle_98_percent_gets_no_expected_rate():
    d = world()
    d = d.with_columns(
        pl.when(pl.col("aco_id") == "A003")
        .then(pl.col("market_admissions") * 20)
        .otherwise(pl.col("market_admissions"))
        .alias("market_admissions")
    )
    rates = me.expected(d, "admissions")
    assert ("A003", 2024) not in rates
    assert sum(year == 2024 for _, year in rates) > 330


def test_2025_comes_from_last_years_market_and_earlier_years_fits():
    d = world(year_2025=True)
    early = d.filter(pl.col("performance_year") < 2025)
    rates = me.expected(early, "admissions", lag_of(d, 2025))
    assert ("A010", 2025) in rates
    here = d.filter(pl.col("performance_year") == 2025)
    got = np.array([rates.get((a, 2025), np.nan) for a in here["aco_id"]])
    ok = np.isfinite(got)
    resid = np.log(here["y_admissions"].to_numpy()[ok] / got[ok])
    assert np.abs(resid - resid.mean()).mean() < 0.06


def test_low_coverage_rows_are_left_out():
    d = world().with_columns(
        pl.when(pl.col("aco_id") == "A001").then(0.5).otherwise(0.97).alias("covered_admissions")
    )
    out = me.study(d, "admissions")
    assert out["n"] == 3 * 359
    assert ("A001", 2024) not in me.expected(d, "admissions")


def test_every_number_is_json_safe(good):
    _, out = good
    json.dumps(out, allow_nan=False)
