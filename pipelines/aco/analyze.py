"""What moves with spend, benchmarks and savings. Associations between ACOs, not causal effects.

Run: uv run python -m aco.analyze. Reads data/aco, writes model_results.json.
Method: docs/prd/aco-pipeline-plan.md, definitions 12 and 16.
"""

import hashlib
import json
from pathlib import Path

import numpy as np
import polars as pl
import statsmodels.api as sm
from statsmodels.stats.outliers_influence import variance_inflation_factor

from aco import (
    benchmarks,
    casemix,
    casemix_proof,
    closing,
    market_proof,
    quality,
    returning,
    savings_sources,
)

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


def trim(d: pl.DataFrame, columns: list[str]) -> pl.DataFrame:
    """Drop rows outside the 1st–99th percentile of any column. Bounds come from the full data."""
    keep = pl.lit(True)
    for c in columns:
        keep = keep & pl.col(c).is_between(d[c].quantile(0.01), d[c].quantile(0.99))
    return d.filter(keep)


def _per_sd(d: pl.DataFrame, name: str) -> dict:
    sd = d[name].std()
    z = d.with_columns(((pl.col(name) - d[name].mean()) / sd).alias(name))
    fit = _ols(
        z["savings_pct"].to_numpy(),
        _design(z, [name], ["performance_year", "track"]),
        _codes(z),
    )
    ci = fit.conf_int()
    return {
        "n": z.height,
        "sd": _r(sd),
        "points_per_sd": _r(fit.params[1]),
        "low": _r(ci[1, 0]),
        "high": _r(ci[1, 1]),
        "p_value": _r(fit.pvalues[1]),
    }


def _correct(rows: list[dict]) -> None:
    for row, q in zip(rows, benjamini_hochberg([r["p_value"] for r in rows]), strict=True):
        row["q_value"] = _r(q)
        row["detectable"] = bool(q < 0.05)


# CMS suppresses small counts of institutionalized people, so a blank is not a nursing home.
HOME = pl.col("percent_lti").fill_null(0) >= casemix.NURSING_HOME_SHARE


def _levels(df: pl.DataFrame) -> pl.DataFrame:
    return prepare(df).with_columns(
        (pl.col("gross") / pl.col("benchmark") * 100).alias("savings_pct"),
        pl.col("person_years").log().alias("log_person_years"),
        (pl.col("revenue_category") == "low").cast(pl.Float64).alias("low_revenue"),
        (pl.col("hcc_agnd_py") / pl.col("hcc_agnd_by3")).alias("risk_ratio_aged_nondual"),
        pl.col("quality_score").alias("quality_2022_2023"),
        pl.col("quality_score").alias("quality_2024_2025"),
    )


def _verdict(fits: list[dict]) -> str:
    found = [f["detectable"] for f in fits]
    one_sign = len({f["points_per_sd"] > 0 for f in fits}) == 1
    return "holds" if all(found) and one_sign else "outliers" if any(found) else "none"


def savings_rate_drivers(df: pl.DataFrame) -> list[dict]:
    """One driver at a time against gross savings as a share of benchmark, per standard deviation.

    Controls: year and track. Every driver tested is reported. q-values adjust for testing several.

    A straight line through every ACO can be set by a handful of extreme ones; some have 2 to 4
    times the usual admissions. So each driver is refit without nursing-home ACOs, without the top
    and bottom 1% of driver and savings rate, and on its rank instead of its value. The verdict is
    `holds` if all four detect it with one sign, `none` if none do, and `outliers` if the answer
    depends on which is asked.
    """
    base = _levels(df)
    out = []
    for name, controllable in LEVEL_DRIVERS.items():
        d = base.drop_nulls([name, "savings_pct"])
        # The quality score changed regime in 2024, so the two are never pooled (definition 5).
        if name == "quality_2022_2023":
            d = d.filter(pl.col("performance_year") < 2024)
        if name == "quality_2024_2025":
            d = d.filter(pl.col("performance_year") >= 2024)
        out.append(
            {
                "driver": name,
                "controllable": controllable,
                **_per_sd(d, name),
                "checks": {
                    "without_nursing_homes": _per_sd(d.filter(~HOME), name),
                    "without_outliers": _per_sd(trim(d, [name, "savings_pct"]), name),
                    "ranks": _per_sd(d.with_columns(pl.col(name).rank()), name),
                },
            }
        )
    _correct(out)
    for check in out[0]["checks"]:
        _correct([r["checks"][check] for r in out])
    for row in out:
        row["verdict"] = _verdict([row, *row["checks"].values()])
    return sorted(out, key=lambda r: -abs(r["points_per_sd"]))


def joint_drivers(df: pl.DataFrame) -> dict:
    """Every driver in one model, so ones that travel together can't share credit.

    Quality scores are left out: their two regimes are never pooled. Same four fits and verdict as
    one at a time. PY2025 is scored twice on fits that never saw it: ACOs whose drivers sit within
    the earlier years' 1st-99th percentile, and every ACO. Both sides are centered by track, so it
    counts differences between ACOs and not the year's average.
    """
    names = [n for n in LEVEL_DRIVERS if not n.startswith("quality_")]
    base = _levels(df).drop_nulls([*names, "savings_pct"]).sort("aco_id", "performance_year")

    def fit(d: pl.DataFrame) -> list[dict]:
        z = d.with_columns([(pl.col(n) - d[n].mean()) / d[n].std() for n in names])
        x = _design(z, names, ["performance_year", "track"])
        out = _ols(z["savings_pct"].to_numpy(), x, _codes(z))
        ci = out.conf_int()
        rows = [
            {
                "driver": n,
                "n": z.height,
                "points_per_sd": _r(out.params[i]),
                "low": _r(ci[i, 0]),
                "high": _r(ci[i, 1]),
                "p_value": _r(out.pvalues[i]),
            }
            for i, n in enumerate(names, start=1)
        ]
        _correct(rows)
        return rows

    main = fit(base)
    checks = {
        "without_nursing_homes": fit(base.filter(~HOME)),
        "without_outliers": fit(trim(base, [*names, "savings_pct"])),
        "ranks": fit(base.with_columns([pl.col(n).rank() for n in names])),
    }
    for i, row in enumerate(main):
        row["controllable"] = LEVEL_DRIVERS[row["driver"]]
        row["checks"] = {
            k: {m: v for m, v in c[i].items() if m != "driver"} for k, c in checks.items()
        }
        row["verdict"] = _verdict([row, *row["checks"].values()])

    def score(train: pl.DataFrame, test: pl.DataFrame) -> dict:
        x = _design(train, names, ["performance_year", "track"])
        beta = sm.OLS(train["savings_pct"].to_numpy(), x).fit().params[1 : len(names) + 1]
        pred = pl.Series("pred", test.select(names).to_numpy().astype(float) @ beta)
        both = test.with_columns(pred).with_columns(
            [pl.col(c) - pl.col(c).mean().over("track") for c in ("pred", "savings_pct")]
        )
        y, p = both["savings_pct"].to_numpy(), both["pred"].to_numpy()
        return {"r2": _r(1 - ((y - p) ** 2).sum() / (y**2).sum()), "n": test.height}

    train = base.filter(pl.col("performance_year") < TEST_YEAR)
    test = base.filter(pl.col("performance_year") == TEST_YEAR)
    # Bounds from the earlier years and the drivers only, so a result can't pick who is scored.
    usual = pl.all_horizontal(
        [pl.col(n).is_between(train[n].quantile(0.01), train[n].quantile(0.99)) for n in names]
    )
    return {
        "drivers": sorted(main, key=lambda r: -abs(r["points_per_sd"])),
        "holdout_2025": {
            "in_range": score(trim(train, [*names, "savings_pct"]), test.filter(usual)),
            "every_aco": score(train, test),
        },
    }


def sensitivity(d: pl.DataFrame, outcome: str) -> dict:
    return {
        "weighted_by_person_years": fit_changes(d, outcome, weighted=True),
        "without_outliers": fit_changes(trim(d, [outcome, *DRIVERS]), outcome),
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


def market_tables(proof: dict) -> str:
    df = pl.read_parquet(OUT / "aco_year.parquet")
    tables = market_proof.export(df, pl.read_parquet(OUT / "aco_market.parquet"), proof)
    return json.dumps(tables, separators=(",", ":")) + "\n"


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
        "joint_drivers": joint_drivers(df),
        "yearly_change": benchmarks.yearly_change(recent),
        "quality_measures": quality.associations(
            df, pl.read_parquet(OUT / "quality_measure.parquet")
        ),
        "market": market_proof.run(df, pl.read_parquet(OUT / "aco_market.parquet")),
        "returning_care": returning.run(df, pl.read_parquet(OUT / "county_spend.parquet")),
        "gap_closing": closing.run(df, json.loads((OUT / "case_mix.json").read_text())),
        "savings_sources": savings_sources.run(df),
    }


def main() -> int:
    proof, tables = prove_case_mix(pl.read_parquet(OUT / "aco_year.parquet"))
    # First, because gap closing reads each ACO's similar peers from it.
    (OUT / "case_mix.json").write_text(json.dumps(tables, separators=(",", ":")) + "\n")
    results = {**run(), "case_mix": proof}
    (OUT / "model_results.json").write_text(json.dumps(results, indent=2) + "\n")
    (OUT / "market.json").write_text(market_tables(results["market"]))
    sources = savings_sources.export(pl.read_parquet(OUT / "aco_year.parquet"))
    (OUT / "savings_sources.json").write_text(json.dumps(sources, separators=(",", ":")) + "\n")
    print(f"wrote model_results.json, case_mix.json, market.json and savings_sources.json to {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
