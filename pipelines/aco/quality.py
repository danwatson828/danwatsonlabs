"""Individual quality measures, and how they relate to utilization and savings.

Definitions: CMS PUF data dictionaries PY2022-25 (docs/data/aco-sources.md). Collection types are
different ways of reporting one measure and are never pooled. Nor are years across 2024, when CMS
redefined several measures (e.g. 113 starts at age 45, not 50; 438's criteria changed).
"""

import csv
import re
from pathlib import Path
from typing import NamedTuple

import polars as pl

from aco import schemas
from aco.parse import ParseError, parse_value
from aco.results import SchemaError

PERIODS = ("2022", "2023", "2024", "2025")
REGIMES = ((2022, 2023), (2024, 2025))
MIN_N = 100
# Utilization is per 1,000 person-years; savings_pct is points of savings rate.
OUTCOMES = ("admissions", "snf_discharges", "ed_not_admitted", "savings_pct")


class Measure(NamedTuple):
    name: str
    lower_is_better: bool = False
    # The dictionaries don't state 484's denominator, so it is kept as CMS reports it.
    kind: str = "score_100"


MEASURES = {
    "CAHPS_1": Measure("Getting timely care, appointments and information"),
    "CAHPS_2": Measure("How well providers communicate"),
    "CAHPS_3": Measure("Patients' rating of provider"),
    "CAHPS_4": Measure("Access to specialists"),
    "CAHPS_5": Measure("Health promotion and education"),
    "CAHPS_6": Measure("Shared decision making"),
    "CAHPS_7": Measure("Health and functional status"),
    "CAHPS_8": Measure("Care coordination"),
    "CAHPS_9": Measure("Courteous and helpful office staff"),
    "CAHPS_11": Measure("Stewardship of patient resources"),
    "Measure_479": Measure("Hospital-wide 30-day readmission", True, "score_fraction"),
    "Measure_484": Measure("Unplanned admissions, multiple chronic conditions", True, "number"),
    "QualityID_001": Measure("Diabetes: A1c poor control (>9%)", True),
    "QualityID_110": Measure("Influenza immunization"),
    "QualityID_112": Measure("Breast cancer screening"),
    "QualityID_113": Measure("Colorectal cancer screening"),
    "QualityID_134": Measure("Depression screening and follow-up"),
    "QualityID_226": Measure("Tobacco screening and cessation"),
    "QualityID_236": Measure("Controlling high blood pressure"),
    "QualityID_318": Measure("Screening for future fall risk"),
    "QualityID_370": Measure("Depression remission at 12 months"),
    "QualityID_438": Measure("Statin therapy"),
}
COLUMN = re.compile(r"(CAHPS_\d+|Measure_\d+|QualityID_\d+)(?:_(WI|eCQM|MIPSCQM|MedicareCQM))?")


def columns(period: str) -> dict[str, tuple[str, str]]:
    """Column -> (measure, collection type or "")."""
    out = {}
    for c in schemas.HEADERS[period]:
        if not c.startswith(("CAHPS_", "Measure_", "QualityID_")):
            continue
        m = COLUMN.fullmatch(c)
        if not m or m[1] not in MEASURES:
            raise SchemaError(f"{period}: unknown quality column {c}")
        out[c] = (m[1], m[2] or "")
    return out


def read_quality(path: Path, period: str) -> list[dict]:
    wanted = columns(period)
    id_pattern = re.compile(schemas.aco_id_pattern(period))
    out = []
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        gone = [c for c in ("ACO_ID", *wanted) if c not in (reader.fieldnames or ())]
        if gone:
            raise SchemaError(f"{path.name}: missing columns {gone}")
        for cells in reader:
            aco_id = cells["ACO_ID"].strip()
            if not id_pattern.fullmatch(aco_id):
                raise SchemaError(f"{path.name}: bad ACO id {aco_id!r}")
            for column, (measure, collection) in wanted.items():
                spec = MEASURES[measure]
                try:
                    value, reason = parse_value(cells[column], spec.kind)
                except ParseError as error:
                    raise SchemaError(f"{path.name} {aco_id} {column}: {error}") from error
                if value is not None and not 0 <= value <= 100:
                    raise SchemaError(f"{path.name} {aco_id} {column}: {value} out of range")
                out.append(
                    {
                        "period": period,
                        "aco_id": aco_id,
                        "column": column,
                        "measure": measure,
                        "collection_type": collection,
                        "lower_is_better": spec.lower_is_better,
                        "value": value,
                        "reason": reason,
                    }
                )
    return out


def associations(years: pl.DataFrame, measures: pl.DataFrame) -> dict:
    """Outcome difference per one standard deviation better, one measure at a time.

    Levels compare ACOs, controlling for year, track, share dual, size and risk score. Changes
    compare an ACO with itself a year earlier, which removes fixed traits. Each measure is
    standardized within year and turned so that higher is better. Both families of tests are
    corrected for multiple testing. Each is also refit without the top and bottom 1% of measure and
    outcome, because a few extreme ACOs can make or hide a link. A result holds up only if all four
    find it, with the same sign.
    """
    from aco.analyze import _codes, _design, _ols, _r, benjamini_hochberg, prepare, trim

    def fit(d: pl.DataFrame, y: str, columns: list[str], dummies: list[str], prefix: str) -> dict:
        # Changes have one row per ACO, so clustering gives heteroskedasticity-robust errors.
        out = _ols(d[y].to_numpy(), _design(d, ["quality", *columns], dummies), _codes(d))
        ci = out.conf_int()
        return {
            f"{prefix}n": d.height,
            f"{prefix}estimate": _r(out.params[1]),
            f"{prefix}low": _r(ci[1, 0]),
            f"{prefix}high": _r(ci[1, 1]),
            f"{prefix}p_value": _r(out.pvalues[1]),
        }

    base = prepare(years).with_columns(
        (pl.col("gross") / pl.col("benchmark") * 100).alias("savings_pct"),
        pl.col("person_years").log().alias("log_person_years"),
    )
    controls = ["percent_dual", "log_person_years", "hcc_agnd_py"]
    sign = pl.when("lower_is_better").then(-1.0).otherwise(1.0)
    tests, untested = [], []
    for first, last in REGIMES:
        label = f"{first}-{last}"
        regime = measures.filter(pl.col("period").is_in([str(first), str(last)]))
        for column in sorted(regime["column"].unique()):
            m = regime.filter(pl.col("column") == column)
            info = m.row(0, named=True)
            d = (
                m.with_columns(
                    pl.col("period").cast(pl.Int64).alias("performance_year"),
                    (pl.col("value") * sign).alias("quality"),
                )
                .join(base, on=["aco_id", "performance_year"])
                .drop_nulls(["quality", *OUTCOMES, *controls])
                .with_columns(
                    (
                        (pl.col("quality") - pl.col("quality").mean().over("performance_year"))
                        / pl.col("quality").std().over("performance_year")
                    ).alias("quality")
                )
                .sort("aco_id", "performance_year")
            )
            ident = {k: info[k] for k in ("column", "measure", "collection_type")}
            ident["years"] = label
            if d.height < MIN_N:
                untested.append({**ident, "n": d.height})
                continue
            a, b = (d.filter(pl.col("performance_year") == y) for y in (first, last))
            diff = b.join(a, on="aco_id", suffix="_prev")
            for outcome in OUTCOMES:
                args = (controls, ["performance_year", "track"])
                trimmed = trim(d, ["quality", outcome])
                row = {
                    **ident,
                    "outcome": outcome,
                    **fit(d, outcome, *args, ""),
                    **fit(trimmed, outcome, *args, "trimmed_"),
                    **{
                        f"{prefix}{k}": None
                        for prefix in ("change_", "change_trimmed_")
                        for k in ("estimate", "low", "high", "p_value")
                    },
                    "change_n": diff.height,
                }
                if diff.height >= MIN_N:
                    delta = diff.select(
                        "aco_id",
                        (pl.col("quality") - pl.col("quality_prev")).alias("quality"),
                        (pl.col(outcome) - pl.col(f"{outcome}_prev")).alias("y"),
                    )
                    row |= fit(delta, "y", [], [], "change_")
                    row |= fit(trim(delta, ["quality", "y"]), "y", [], [], "change_trimmed_")
                tests.append(row)
    families = ("", "trimmed_", "change_", "change_trimmed_")
    for prefix in families:
        have = [t for t in tests if t[f"{prefix}p_value"] is not None]
        for t in tests:
            t[f"{prefix}q_value"], t[f"{prefix}detectable"] = None, False
        qs = benjamini_hochberg([t[f"{prefix}p_value"] for t in have])
        for t, q in zip(have, qs, strict=True):
            t[f"{prefix}q_value"], t[f"{prefix}detectable"] = _r(q), bool(q < 0.05)
    for t in tests:
        t["holds_up"] = all(t[f"{p}detectable"] for p in families) and (
            len({t[f"{p}estimate"] > 0 for p in families}) == 1
        )
    return {
        "n_tests": len(tests),
        "units": "Outcome difference per one standard deviation better on the measure",
        "minimum_aco_years": MIN_N,
        "tests": tests,
        "untested": untested,
    }
