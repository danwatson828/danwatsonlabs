import polars as pl
import pytest
from test_aco_casemix import panel

from aco import benchmarks


def test_yearly_change_is_relative_to_the_national_median():
    """Every ACO falls exactly 10% a year, so relative to the country nobody moved."""
    steady = panel(n=100, style=0, wobble=0).sort("aco_id", "performance_year")
    base = steady.filter(pl.col("performance_year") == 2022).select("aco_id", admits="admissions")
    df = steady.join(base, on="aco_id").with_columns(
        admissions=pl.col("admits") * 0.9 ** (pl.col("performance_year") - 2022)
    )
    q = benchmarks.yearly_change(df)["admissions"]
    assert q["n"] == 300
    assert max(abs(v) for v in q["quantiles"]) == pytest.approx(0, abs=1e-9)
