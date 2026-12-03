"""What moves with spend, benchmarks and savings. Associations between ACOs, not causal effects.

Run: uv run python -m aco.analyze. Reads data/aco/aco_year.parquet, writes model_results.json.
Method: docs/prd/aco-pipeline-plan.md, definitions 12 and 16.
"""

import hashlib
import json
from pathlib import Path

import numpy as np
import polars as pl
import statsmodels.api as sm
from statsmodels.stats.outliers_influence import variance_inflation_factor

from aco import benchmarks, casemix_proof, quality

OUT = Path(__file__).resolve().parents[2] / "data" / "aco"
YEARS = [2022, 2023, 2024, 2025]
TEST_YEAR = 2025

# Per 1,000 person-years, as CMS reports them.
DRIVERS = ["admissions", "snf_discharges", "ed_not_admitted", "primary_care_visits"]
OUTCOMES = ["spend", "benchmark", "gross"]

# True: an ACO can plausibly change it. False: structural.
LEVEL_DRIVERS = {
    "admissions": True,
    "snf_discharges": True,
    "ed_not_admitted": True,
    "primary_care_visits": True,
    "snf_length_of_stay": True,
    "snf_payment_per_stay": True,
    "quality_2022_2023": True,
    "quality_2024_2025": True,
    "percent_dual": False,
    "log_person_years": False,
    "low_revenue": False,
    "risk_ratio_aged_nondual": False,
}


def prepare(df: pl.DataFrame) -> pl.DataFrame:
    py = pl.col("person_years")
    return df.filter(
        pl.col("performance_year").is_in(YEARS) & ~pl.col("mid_year_termination")
    ).with_columns(
        (pl.col("ed_visits") - pl.col("ed_visits_admitted")).alias("ed_not_admitted"),
        (pl.col("expenditure_total") / py).alias("spend"),
        (pl.col("benchmark_total") / py).alias("benchmark"),
        (pl.col("benchmark_minus_expenditure") / py).alias("gross"),
    )


def changes(df: pl.DataFrame) -> pl.DataFrame:
    """Year-over-year change per ACO, consecutive years only. Fixed ACO traits drop out."""
    values = [*DRIVERS, *OUTCOMES, "spend_inpatient"]
    d = prepare(df).select("aco_id", "performance_year", "person_years", *values)
    prev = d.with_columns(pl.col("performance_year") + 1)
    joined = d.join(prev, on=["aco_id", "performance_year"], suffix="_prev")
    return joined.select(
        "aco_id",
        "performance_year",
        "person_years",
        *[(pl.col(v) - pl.col(f"{v}_prev")).alias(v) for v in values],
    ).sort("aco_id", "performance_year")


def _design(d: pl.DataFrame, columns: list[str], dummies: list[str]) -> np.ndarray:
    parts = [d.select(columns).to_numpy().astype(float)]
    for name in dummies:
        levels = sorted(d[name].unique().to_list())
        parts.append(
            np.column_stack([(d[name] == v).to_numpy().astype(float) for v in levels[1:]])
            if len(levels) > 1
            else np.empty((d.height, 0))
        )
    return sm.add_constant(np.hstack(parts), has_constant="add")


def _ols(y: np.ndarray, x: np.ndarray, groups: np.ndarray, weights: np.ndarray | None = None):
    model = sm.OLS(y, x) if weights is None else sm.WLS(y, x, weights=weights)
    return model.fit(cov_type="cluster", cov_kwds={"groups": groups})


def _codes(d: pl.DataFrame) -> np.ndarray:
    return d["aco_id"].rank("dense").to_numpy().astype(int)


def _r(x: float) -> float:
    return float(f"{x:.6g}")


def fit_changes(
    d: pl.DataFrame, outcome: str, drivers: list[str] = DRIVERS, weighted: bool = False
) -> dict:
    x = _design(d, drivers, ["performance_year"])
    w = d["person_years"].to_numpy() if weighted else None
    fit = _ols(d[outcome].to_numpy(), x, _codes(d), w)
    ci = fit.conf_int()
    k = len(drivers) + 1
    cov = np.asarray(fit.cov_params())[1:k, 1:k]
    return {
        "n": d.height,
        "clusters": d["aco_id"].n_unique(),
        "r2": _r(fit.rsquared),
        "covariance": [[_r(v) for v in row] for row in (cov + cov.T) / 2],
        "coefficients": {
            name: {
                "estimate": _r(fit.params[i]),
                "se": _r(fit.bse[i]),
                "low": _r(ci[i, 0]),
                "high": _r(ci[i, 1]),
            }
            for i, name in enumerate(drivers, start=1)
        },
    }


def holdout(d: pl.DataFrame, outcome: str) -> dict:
    """Fit on changes before TEST_YEAR, score on TEST_YEAR.

    The test year's average change can't be known in advance, so both sides are centered within the
    test year: the score is about differences between ACOs, not about the national trend.
    """
    train = d.filter(pl.col("performance_year") < TEST_YEAR)
    test = d.filter(pl.col("performance_year") == TEST_YEAR)
    fit = fit_changes(train, outcome)
    beta = np.array([fit["coefficients"][n]["estimate"] for n in DRIVERS])
    pred = test.select(DRIVERS).to_numpy() @ beta
    y = test[outcome].to_numpy()
    y, pred = y - y.mean(), pred - pred.mean()
    return {
        "train_n": train.height,
        "test_n": test.height,
        "coefficients": fit["coefficients"],
        "r2_out_of_sample": _r(1 - ((y - pred) ** 2).sum() / (y**2).sum()),
        "rmse": _r(float(np.sqrt(((y - pred) ** 2).mean()))),
        "rmse_no_model": _r(float(np.sqrt((y**2).mean()))),
    }


def benjamini_hochberg(p: list[float]) -> list[float]:
    m = len(p)
    out = [0.0] * m
    running = 1.0
    for rank, i in sorted(enumerate(sorted(range(m), key=lambda j: p[j]), 1), reverse=True):
        running = min(running, p[i] * m / rank)
        out[i] = running
    return out


def collinearity(d: pl.DataFrame) -> dict[str, float]:
    x = sm.add_constant(d.select(DRIVERS).to_numpy())
    return {n: _r(variance_inflation_factor(x, i)) for i, n in enumerate(DRIVERS, start=1)}


def without_outliers(d: pl.DataFrame, outcome: str) -> pl.DataFrame:
    """Drop rows outside the 1st–99th percentile of the outcome or any driver."""
    keep = pl.lit(True)
    for c in [outcome, *DRIVERS]:
        keep = keep & pl.col(c).is_between(d[c].quantile(0.01), d[c].quantile(0.99))
    return d.filter(keep)


def savings_rate_drivers(df: pl.DataFrame) -> list[dict]:
    """One driver at a time against gross savings as a share of benchmark, per standard deviation.

    Controls: year and track. Every driver tested is reported. q-values adjust for testing several.
    """
    base = prepare(df).with_columns(
        (pl.col("gross") / pl.col("benchmark") * 100).alias("savings_pct"),
        pl.col("person_years").log().alias("log_person_years"),
        (pl.col("revenue_category") == "low").cast(pl.Float64).alias("low_revenue"),
        (pl.col("hcc_agnd_py") / pl.col("hcc_agnd_by3")).alias("risk_ratio_aged_nondual"),
        pl.col("quality_score").alias("quality_2022_2023"),
        pl.col("quality_score").alias("quality_2024_2025"),
    )
    out = []
    for name, controllable in LEVEL_DRIVERS.items():
        d = base.drop_nulls([name, "savings_pct"])
        # The quality score changed regime in 2024, so the two are never pooled (definition 5).
        if name == "quality_2022_2023":
            d = d.filter(pl.col("performance_year") < 2024)
        if name == "quality_2024_2025":
            d = d.filter(pl.col("performance_year") >= 2024)
        sd = d[name].std()
        d = d.with_columns(((pl.col(name) - d[name].mean()) / sd).alias(name))
        fit = _ols(
            d["savings_pct"].to_numpy(),
            _design(d, [name], ["performance_year", "track"]),
            _codes(d),
        )
        ci = fit.conf_int()
        out.append(
            {
                "driver": name,
                "controllable": controllable,
                "n": d.height,
                "sd": _r(sd),
                "points_per_sd": _r(fit.params[1]),
                "low": _r(ci[1, 0]),
                "high": _r(ci[1, 1]),
                "p_value": _r(fit.pvalues[1]),
            }
        )
    for row, q in zip(out, benjamini_hochberg([r["p_value"] for r in out]), strict=True):
        row["q_value"] = _r(q)
        row["detectable"] = q < 0.05
    return sorted(out, key=lambda r: -abs(r["points_per_sd"]))


def sensitivity(d: pl.DataFrame, outcome: str) -> dict:
    return {
        "weighted_by_person_years": fit_changes(d, outcome, weighted=True),
        "without_outliers": fit_changes(without_outliers(d, outcome), outcome),
        # PY2023 spend omits COVID episodes but utilization doesn't: drop changes touching it.
        "only_2024_to_2025": fit_changes(d.filter(pl.col("performance_year") == 2025), outcome),
        "at_least_10000_person_years": fit_changes(
            d.filter(pl.col("person_years") >= 10_000), outcome
        ),
    }


def rates_by_cms(measure: str) -> pl.DataFrame:
    q = pl.read_parquet(OUT / "quality_measure.parquet").filter(pl.col("column") == measure)
    return q.select("aco_id", pl.col("period").cast(pl.Int64).alias("performance_year"), "value")


def prove_case_mix(df: pl.DataFrame) -> tuple[dict, dict]:
    """Minutes, not seconds: every model refit hundreds of times on held-out ACOs."""
    return casemix_proof.run(
        df.filter(pl.col("performance_year").is_in(YEARS)),
        {"admissions": ("Measure_484", rates_by_cms("Measure_484"))},
    )


def run() -> dict:
    source = OUT / "aco_year.parquet"
    df = pl.read_parquet(source)
    d = changes(df)
    non_inpatient = d.with_columns((pl.col("spend") - pl.col("spend_inpatient")).alias("spend"))
    recent = df.filter(pl.col("performance_year").is_in(YEARS))
    return {
        "not_causal": True,
        "dataset_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "years": YEARS,
        "units": "Dollars per person-year for +1 per 1,000 person-years",
        "changes": {o: fit_changes(d, o) for o in OUTCOMES},
        "holdout_2025": {o: holdout(d, o) for o in OUTCOMES},
        "sensitivity": {
            "spend": {
                **sensitivity(d, "spend"),
                "excluding_inpatient": fit_changes(non_inpatient, "spend"),
            },
            "gross": sensitivity(d, "gross"),
        },
        "collinearity_vif": collinearity(d),
        "savings_rate_drivers": savings_rate_drivers(df),
        "yearly_change": benchmarks.yearly_change(recent),
        "quality_measures": quality.associations(
            df, pl.read_parquet(OUT / "quality_measure.parquet")
        ),
    }


def main() -> int:
    proof, tables = prove_case_mix(pl.read_parquet(OUT / "aco_year.parquet"))
    results = {**run(), "case_mix": proof}
    (OUT / "model_results.json").write_text(json.dumps(results, indent=2) + "\n")
    (OUT / "case_mix.json").write_text(json.dumps(tables, separators=(",", ":")) + "\n")
    print(f"wrote model_results.json and case_mix.json to {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
