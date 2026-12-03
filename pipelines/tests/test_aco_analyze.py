"""Statistics: docs/prd/aco-pipeline-plan.md, "Statistics and scenario model" and definition 12.

Synthetic panels have known answers, so these check the method. The last tests check the committed
results against the committed dataset.
"""

import json

import numpy as np
import polars as pl
import pytest

from aco import analyze


def panel(n=300, years=(2022, 2023, 2024, 2025), beta=(20.0, 10.0, 3.0, 0.2), noise=50.0, seed=1):
    rng = np.random.default_rng(seed)
    rows = []
    for i in range(n):
        base = rng.normal((250, 45, 420, 4000), (30, 8, 60, 600))
        effect = rng.normal(0, 2000)  # fixed ACO effect, must difference out
        for y in years:
            x = base + rng.normal(0, (8, 3, 15, 200))
            spend = 5000 + effect + 400 * (y - 2022) + x @ np.array(beta) + rng.normal(0, noise)
            rows.append(
                {
                    "aco_id": f"A{i:04d}",
                    "performance_year": y,
                    "admissions": x[0],
                    "snf_discharges": x[1],
                    "ed_visits": x[2] + 180,
                    "ed_visits_admitted": 180.0,
                    "primary_care_visits": x[3],
                    "person_years": 10_000.0,
                    "expenditure_total": spend * 10_000,
                    "benchmark_total": 15_000 * 10_000.0,
                    "benchmark_minus_expenditure": (15_000 - spend) * 10_000,
                    "spend_inpatient": 3000.0,
                    "mid_year_termination": False,
                }
            )
    return pl.DataFrame(rows)


def test_recovers_known_coefficients_despite_aco_effects():
    out = analyze.fit_changes(analyze.changes(panel()), "spend")
    for name, true in zip(analyze.DRIVERS, (20.0, 10.0, 3.0, 0.2), strict=True):
        c = out["coefficients"][name]
        assert abs(c["estimate"] - true) < 4 * c["se"]
        assert c["low"] < c["estimate"] < c["high"]


def test_reports_a_null_driver_as_null():
    out = analyze.fit_changes(analyze.changes(panel(beta=(20.0, 0.0, 0.0, 0.0))), "spend")
    c = out["coefficients"]["snf_discharges"]
    assert c["low"] < 0 < c["high"]


def test_changes_use_only_consecutive_years():
    df = panel(n=5).filter(~((pl.col("aco_id") == "A0000") & (pl.col("performance_year") == 2023)))
    d = analyze.changes(df)
    mine = d.filter(pl.col("aco_id") == "A0000")
    assert mine["performance_year"].to_list() == [2025]
    assert d.height == 4 * 3 + 1


def test_mid_year_terminations_are_dropped():
    df = panel(n=3).with_columns(
        (pl.col("mid_year_termination") | (pl.col("aco_id") == "A0001")).alias(
            "mid_year_termination"
        )
    )
    assert "A0001" not in analyze.changes(df)["aco_id"].to_list()


def test_ed_excludes_visits_that_end_in_admission():
    """Those are already in admissions, so counting both would double count."""
    d = analyze.prepare(panel(n=1))
    assert (d["ed_not_admitted"] == d["ed_visits"] - d["ed_visits_admitted"]).all()


def test_errors_are_clustered_by_aco():
    d = analyze.changes(panel(n=60))
    out = analyze.fit_changes(d, "spend")
    assert out["clusters"] == d["aco_id"].n_unique() < out["n"]
    # Duplicating every row inside its cluster adds no information, so errors must not shrink much.
    twice = analyze.fit_changes(pl.concat([d, d]), "spend")
    for name in analyze.DRIVERS:
        a, b = (o["coefficients"][name]["se"] for o in (out, twice))
        assert b == pytest.approx(a, rel=0.03)


def test_holdout_never_sees_2025():
    df = panel()
    base = analyze.holdout(analyze.changes(df), "spend")
    broken = df.with_columns(
        pl.when(pl.col("performance_year") == 2025)
        .then(pl.col("expenditure_total") * np.pi)
        .otherwise(pl.col("expenditure_total"))
        .alias("expenditure_total")
    )
    again = analyze.holdout(analyze.changes(broken), "spend")
    assert again["coefficients"] == base["coefficients"]
    assert base["r2_out_of_sample"] > 0.9
    assert again["r2_out_of_sample"] != base["r2_out_of_sample"]


def test_holdout_scores_a_useless_model_near_zero():
    h = analyze.holdout(analyze.changes(panel(beta=(0.0, 0.0, 0.0, 0.0))), "spend")
    assert h["r2_out_of_sample"] < 0.02


def test_benjamini_hochberg():
    """Worked by hand: p(i) × m / i, made monotone from the largest down."""
    assert analyze.benjamini_hochberg([0.01, 0.04, 0.03, 0.5]) == pytest.approx(
        [0.04, 0.16 / 3, 0.16 / 3, 0.5]
    )


# --- committed results ---

RESULTS = json.loads((analyze.OUT / "model_results.json").read_text())


def _close(a, b, path=""):
    if isinstance(a, dict):
        assert a.keys() == b.keys(), path
        for k in a:
            _close(a[k], b[k], f"{path}/{k}")
    elif isinstance(a, list):
        assert len(a) == len(b), path
        for i, (x, y) in enumerate(zip(a, b, strict=True)):
            _close(x, y, f"{path}/{i}")
    elif isinstance(a, float):
        assert a == pytest.approx(b, rel=1e-3, abs=1e-6), path
    else:
        assert a == b, path


def test_committed_results_match_the_committed_dataset():
    # The case-mix proof takes minutes; test_aco_casemix.py reruns it.
    _close(
        json.loads(json.dumps(analyze.run())), {k: v for k, v in RESULTS.items() if k != "case_mix"}
    )


def test_results_list_every_driver_including_nulls():
    tested = {d["driver"] for d in RESULTS["savings_rate_drivers"]}
    assert tested == set(analyze.LEVEL_DRIVERS)
    assert all(0 <= d["q_value"] <= 1 for d in RESULTS["savings_rate_drivers"])


def test_results_state_their_limits():
    assert RESULTS["not_causal"] is True
    assert RESULTS["years"] == [2022, 2023, 2024, 2025]


def test_savings_findings_are_stress_tested():
    assert len(RESULTS["sensitivity"]["gross"]) >= 4


def test_covariance_agrees_with_the_standard_errors():
    fit = RESULTS["changes"]["gross"]
    assert len(fit["covariance"]) == len(analyze.DRIVERS)
    for i, name in enumerate(analyze.DRIVERS):
        se = fit["coefficients"][name]["se"]
        assert fit["covariance"][i][i] == pytest.approx(se**2, rel=1e-3)
        assert fit["covariance"][i] == [row[i] for row in fit["covariance"]]
