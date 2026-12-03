"""The rules in docs/methods/aco-market.md, on synthetic ACOs where the truth is known."""

import json
import math

import numpy as np
import polars as pl
import pytest

from aco import market_proof as mp
from aco.build import OUT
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


# --- what the app may show ---

SHOWN = {
    "admissions": {"shown": True, "may_lag": True},
    "snf_discharges": {"shown": False, "may_lag": False},
}


def acos(year, rates, **extra):
    n = len(rates)
    base = {
        "aco_id": [f"A{i}" for i in range(n)],
        "performance_year": [year] * n,
        "y_admissions": [float(r) for r in rates],
        "y_snf_discharges": [50.0] * n,
    }
    return pl.DataFrame(base | extra)


def markets(year, values, covered=0.97, own=0.1):
    n = len(values)
    return pl.DataFrame(
        {
            "aco_id": [f"A{i}" for i in range(n)],
            "performance_year": [year] * n,
            "market_admissions": [float(v) for v in values],
            "covered_admissions": [covered] * n if isinstance(covered, float) else covered,
            "market_snf_discharges": [50.0] * n,
            "covered_snf_discharges": [0.97] * n,
            "own_share": [own] * n,
        }
    )


def test_each_ratio_is_to_the_typical_aco_and_the_typical_acos_counties():
    out = mp.tables(acos(2024, [200, 800]), markets(2024, [100, 400]), SHOWN, {2024: ["A0", "A1"]})
    t = out["2024"]
    assert t["market_year"] == 2024
    assert t["aco_id"] == ["A0", "A1"]
    # Typical is the geometric mean, as in the test: 400 and 200.
    assert t["measures"]["admissions"]["aco"] == [0.5, 2.0]
    assert t["measures"]["admissions"]["market"] == [0.5, 2.0]


def test_a_measure_that_failed_is_not_written_at_all():
    out = mp.tables(acos(2024, [200, 800]), markets(2024, [100, 400]), SHOWN, {2024: ["A0", "A1"]})
    assert list(out["2024"]["measures"]) == ["admissions"]


def test_2025_uses_last_years_market_and_says_so():
    out = mp.tables(acos(2025, [200, 800]), markets(2024, [100, 400]), SHOWN, {2025: ["A0", "A1"]})
    assert out["2025"]["market_year"] == 2024
    assert out["2025"]["measures"]["admissions"]["market"] == [0.5, 2.0]


def test_a_measure_that_may_not_be_a_year_old_is_left_out_of_2025():
    verdicts = {"admissions": {"shown": True, "may_lag": False}}
    out = mp.tables(
        acos(2025, [200, 800]), markets(2024, [100, 400]), verdicts, {2025: ["A0", "A1"]}
    )
    assert out["2025"]["measures"] == {}


def test_every_aco_without_a_figure_has_a_reason():
    out = mp.tables(
        acos(2025, [200, 800, 400]),
        markets(2024, [100, 400], covered=[0.97, 0.5]),
        SHOWN,
        {2025: ["A0", "A1", "A2", "A3"]},
    )
    assert out["2025"]["missing"] == {
        "A1": "hidden_counties",  # under 90% of its person-years in counties with a rate
        "A2": "no_market_year",  # not in last year's county file
        "A3": "not_tested",  # left mid-year, small, or a nursing-home ACO
    }
    assert out["2025"]["aco_id"] == ["A0"]


def test_own_share_travels_with_the_figure():
    out = mp.tables(
        acos(2024, [200, 800]), markets(2024, [100, 400], own=0.25), SHOWN, {2024: ["A0", "A1"]}
    )
    assert out["2024"]["own_share"] == [0.25, 0.25]


# docs/methods/aco-market.md, "What the app may show".
COUNTS = {
    "2022": (458, 22, 0, 2),
    "2023": (422, 29, 0, 2),
    "2024": (447, 27, 0, 2),
    "2025": (390, 30, 49, 3),
}


def test_the_committed_file_accounts_for_every_aco():
    df = pl.read_parquet(OUT / "aco_year.parquet")
    for year, t in json.loads((OUT / "market.json").read_text()).items():
        ids = df.filter(pl.col("performance_year") == int(year))["aco_id"].to_list()
        assert sorted(t["aco_id"] + list(t["missing"])) == sorted(ids)
        why = list(t["missing"].values())
        reasons = ("not_tested", "no_market_year", "hidden_counties")
        assert (len(t["aco_id"]), *(why.count(r) for r in reasons)) == COUNTS[year]


def test_committed_ratios_by_another_route():
    df = pl.read_parquet(OUT / "aco_year.parquet")
    t = json.loads((OUT / "market.json").read_text())["2024"]
    rate = dict(
        df.filter(pl.col("performance_year") == 2024).select("aco_id", "admissions").iter_rows()
    )
    typical = math.exp(sum(math.log(rate[i]) for i in t["aco_id"]) / len(t["aco_id"]))
    for i, r in zip(t["aco_id"], t["measures"]["admissions"]["aco"], strict=True):
        assert r == pytest.approx(rate[i] / typical, rel=1e-3)
