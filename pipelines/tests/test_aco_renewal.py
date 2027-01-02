"""How savings rates move to the next agreement: the fitting, and the committed results."""

import json
from datetime import date

import numpy as np
import polars as pl
import pytest

from aco.renewal import OUT, fit, full_years, pairs, predict, run


def rows(*rs):
    cols = ["aco_id", "performance_year", "savings_rate", "current_start_date"]
    return full_years(
        pl.DataFrame([dict(zip(cols, r, strict=True)) for r in rs]).with_columns(
            assigned_beneficiaries=pl.lit(10_000),
            mid_year_termination=pl.lit(value=False),
            months=pl.lit(12),
        )
    )


def test_pairs_sort_new_agreements_from_continuing_ones():
    old, new = date(2022, 1, 1), date(2025, 1, 1)
    d = rows(
        ("A1", 2022, 0.05, old),
        ("A1", 2025, 0.06, old),
        ("A2", 2022, 0.05, old),
        ("A2", 2025, 0.03, new),
        # Signed again in 2024: 2025 is its second year, so it is neither.
        ("A3", 2022, 0.05, old),
        ("A3", 2025, 0.02, date(2024, 1, 1)),
    )
    assert pairs(d, 3, "same")["aco_id"].to_list() == ["A1"]
    assert pairs(d, 3, "new")["aco_id"].to_list() == ["A2"]


def test_recovers_a_known_line_and_spread():
    g = np.random.default_rng(0)
    n = 4000
    x, people = g.normal(0.04, 0.04, n), g.integers(5_000, 50_000, n)
    spread = np.sqrt(0.0004 + 6 / people)
    p = pl.DataFrame(
        {
            "savings_rate_before": x,
            "savings_rate": 0.02 + 0.5 * x + spread * g.normal(size=n),
            "assigned_beneficiaries": people,
        }
    )
    m = fit(p)
    assert m["slope"] == pytest.approx(0.5, abs=0.03)
    assert m["intercept"] == pytest.approx(0.02, abs=0.002)
    small, big = predict(m, 0.04, 5_000), predict(m, 0.04, 50_000)
    assert small.mean() == pytest.approx(0.04, abs=0.002)
    assert small.std() > big.std()


def test_committed_results_are_current_and_passed():
    saved = json.loads((OUT / "renewal.json").read_text())
    now = run(pl.read_parquet(OUT / "aco_year.parquet"))
    for name, m in saved["models"].items():
        assert all(m["test"]["passes"].values()), name
        assert m["slope"] == pytest.approx(now["models"][name]["slope"], rel=1e-6)
        assert m["shape"] == pytest.approx(now["models"][name]["shape"], abs=1e-3)
    assert saved["prior_savings"]["with_growth"]["close"] < 0.75  # why it's out of the averages
