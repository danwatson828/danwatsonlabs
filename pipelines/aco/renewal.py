"""How savings rates move to an ACO's next agreement: docs/methods/aco-renewal.md.

Run: uv run python -m aco.renewal. Reads data/aco/aco_year.parquet, writes data/aco/renewal.json.
"""

import json
from datetime import date
from pathlib import Path

import numpy as np
import polars as pl

OUT = Path(__file__).resolve().parents[2] / "data" / "aco"
YEARS = (2022, 2023, 2024, 2025)
AHEAD = (2, 3)
KINDS = ("new", "same")
#: Points kept of the spread's shape. Each stands for an equal share of years.
POINTS = 100


def full_years(df: pl.DataFrame) -> pl.DataFrame:
    return df.filter(
        (pl.col("performance_year") >= 2018)
        & ~pl.col("mid_year_termination").fill_null(False)
        & (pl.col("months").fill_null(12) == 12)
    ).sort("aco_id", "performance_year")


def pairs(d: pl.DataFrame, ahead: int, kind: str) -> pl.DataFrame:
    """Each ACO's savings rate in a year and `ahead` years before it."""
    cols = d.select(
        "aco_id", "performance_year", "savings_rate", "current_start_date", "assigned_beneficiaries"
    )
    before = cols.with_columns(pl.col("performance_year") + ahead)
    j = cols.join(before, on=["aco_id", "performance_year"], suffix="_before").filter(
        pl.col("performance_year").is_in(YEARS)
    )
    if kind == "same":
        return j.filter(pl.col("current_start_date") == pl.col("current_start_date_before"))
    return j.filter(pl.col("current_start_date") == pl.date(pl.col("performance_year"), 1, 1))


def fit(p: pl.DataFrame) -> dict:
    x = p["savings_rate_before"].to_numpy()
    y = p["savings_rate"].to_numpy()
    small = 1 / p["assigned_beneficiaries"].to_numpy()
    slope, intercept = np.polyfit(x, y, 1)
    left = y - (slope * x + intercept)
    b, a = np.polyfit(small, left**2, 1)
    floor = float(np.mean(left**2)) / 4
    spread = np.sqrt(np.maximum(floor, a + b * small))
    shape = np.quantile(left / spread, (np.arange(POINTS) + 0.5) / POINTS)
    return {
        "slope": float(slope),
        "intercept": float(intercept),
        "variance": [float(a), float(b)],
        "floor": floor,
        "shape": shape - shape.mean(),
        "pairs": len(x),
    }


def predict(m: dict, rate: float, people: float) -> np.ndarray:
    a, b = m["variance"]
    spread = np.sqrt(max(m["floor"], a + b / people))
    return m["intercept"] + m["slope"] * rate + spread * m["shape"]


def held_out(p: pl.DataFrame) -> dict:
    """Every pair predicted by a model fitted on the other target years."""
    real, points, flat = [], [], []
    for (year,), test in sorted(p.group_by("performance_year")):
        train = p.filter(pl.col("performance_year") != year)
        m = fit(train)
        for r in test.iter_rows(named=True):
            real.append(r["savings_rate"])
            points.append(predict(m, r["savings_rate_before"], r["assigned_beneficiaries"]))
            flat.append(train["savings_rate"].mean())
    y, z = np.array(real), np.array(points)
    low, high = np.quantile(z, [0.1, 0.9], axis=1)
    return {
        "pairs": len(y),
        "in_range": float(np.mean((y >= low) & (y <= high))),
        "miss": float(np.mean(z.mean(axis=1) - y)),
        "over_target": float(np.mean(y < 0)),
        "over_target_said": float(np.mean(z < 0)),
        "error_ratio": float(
            np.mean((z.mean(axis=1) - y) ** 2) / np.mean((np.array(flat) - y) ** 2)
        ),
    }


def passes(t: dict) -> dict:
    return {
        "range": 0.7 <= t["in_range"] <= 0.9,
        "middle": abs(t["miss"]) < 0.01,
        "owing": abs(t["over_target"] - t["over_target_said"]) <= 0.04,
        "helps": t["error_ratio"] < 1,
    }


def prior_savings_check(d: pl.DataFrame) -> dict:
    """42 CFR 425.658 rebuilt from results files, against CMS's own figure: half of average savings
    per person over the three years before, scaled down if the ACO has grown since (b)(3)(ii)."""
    past = {
        (r["aco_id"], r["performance_year"]): (
            r["benchmark_minus_expenditure"] / r["person_years"],
            r["person_years"],
        )
        for r in d.iter_rows(named=True)
    }
    out = {}
    for name, grown in (("without_growth", False), ("with_growth", True)):
        off = []
        for r in d.iter_rows(named=True):
            year, got = r["performance_year"], r["prior_savings_adjustment"]
            if year < 2024 or r["current_start_date"] != date(year, 1, 1) or not got:
                continue
            years = [past.get((r["aco_id"], year - k)) for k in (1, 2, 3)]
            people = [y[1] for y in years if y]
            mine = 0.5 * sum(y[0] for y in years if y) / 3
            if grown and people:
                # Against its latest year, the closest thing published to benchmark year 3.
                mine *= min(1, float(np.mean(people)) / people[0])
            off.append((mine, got))
        out[name] = {
            "acos": len(off),
            "close": float(np.mean([abs(a - b) <= max(25, 0.1 * b) for a, b in off])),
            "median_ratio": float(np.median([a / b for a, b in off])),
        }
    return out


def run(df: pl.DataFrame) -> dict:
    d = full_years(df)
    models = {}
    for h in AHEAD:
        for kind in KINDS:
            p = pairs(d, h, kind)
            test = held_out(p)
            m = fit(p)
            models[f"{kind}_{h}"] = {
                **{k: m[k] for k in ("slope", "intercept", "variance", "floor", "pairs")},
                "shape": [round(float(v), 4) for v in m["shape"]],
                "test": {**test, "passes": passes(test)},
            }
    last = d.filter(pl.col("performance_year") == 2025)
    return {
        "models": models,
        "prior_savings": prior_savings_check(d),
        "spending_per_person": float(last["expenditure_total"].sum() / last["person_years"].sum()),
    }


def main() -> None:
    results = run(pl.read_parquet(OUT / "aco_year.parquet"))
    (OUT / "renewal.json").write_text(json.dumps(results, indent=2) + "\n")
    for name, m in results["models"].items():
        t = m["test"]
        print(
            name,
            f"{m['slope']:.2f} {m['intercept']:.4f}",
            {k: round(v, 4) for k, v in t.items() if k != "passes"},
            t["passes"],
        )  # noqa: E501
    print(results["prior_savings"], round(results["spending_per_person"]))


if __name__ == "__main__":
    main()
