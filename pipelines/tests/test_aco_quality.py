"""Individual quality measures.

Sources: CMS PUF data dictionaries PY2022-25 (docs/data/aco-sources.md), "CAHPS", "Measure" and
"QualityID" entries and notes: "-" means missing or unavailable, and a lower rate is better for
QualityID_001, Measure_479 and Measure_484 only.
"""

import json

import numpy as np
import polars as pl
import pytest

from aco import quality, schemas
from aco.analyze import OUT
from aco.results import SchemaError

COLUMNS = list(quality.columns("2025"))


def write(path, rows, columns=COLUMNS):
    head = ["ACO_ID", *columns]
    body = [",".join([i, *[cells.get(c, "-") for c in columns]]) for i, cells in rows.items()]
    path.write_text("\n".join([",".join(head), *body]) + "\n")
    return path


def read(tmp_path, cells, aco="A1234"):
    rows = quality.read_quality(write(tmp_path / "r.csv", {aco: cells}), "2025")
    return {r["column"]: r for r in rows}


def test_every_quality_column_in_every_recorded_header_is_mapped():
    for period in quality.PERIODS:
        found = {
            c for c in schemas.HEADERS[period] if c.startswith(("CAHPS_", "Measure_", "QualityID_"))
        }
        assert set(quality.columns(period)) == found, period


def test_lower_is_better_only_where_cms_says_so():
    assert {m for m, d in quality.MEASURES.items() if d.lower_is_better} == {
        "QualityID_001",
        "Measure_479",
        "Measure_484",
    }


def test_collection_types_stay_apart(tmp_path):
    rows = read(tmp_path, {"QualityID_236_eCQM": "70", "QualityID_236_MedicareCQM": "80"})
    ecqm, medicare = rows["QualityID_236_eCQM"], rows["QualityID_236_MedicareCQM"]
    assert (ecqm["measure"], ecqm["collection_type"], ecqm["value"]) == (
        "QualityID_236",
        "eCQM",
        70,
    )
    assert (medicare["collection_type"], medicare["value"]) == ("MedicareCQM", 80)


def test_dash_is_missing_with_a_reason_and_zero_is_a_value(tmp_path):
    rows = read(tmp_path, {"CAHPS_1": "-", "QualityID_236_MIPSCQM": "0"})
    assert (rows["CAHPS_1"]["value"], rows["CAHPS_1"]["reason"]) == (None, "not_available")
    assert rows["QualityID_236_MIPSCQM"]["value"] == 0
    assert rows["QualityID_236_MIPSCQM"]["reason"] is None


def test_readmission_fraction_becomes_a_percentage(tmp_path):
    assert read(tmp_path, {"Measure_479": "0.1716"})["Measure_479"]["value"] == pytest.approx(17.16)


@pytest.mark.parametrize(
    ("column", "bad"), [("CAHPS_1", "101"), ("CAHPS_1", "-5"), ("Measure_479", "17.2")]
)
def test_out_of_range_fails(tmp_path, column, bad):
    with pytest.raises(SchemaError):
        read(tmp_path, {column: bad})


def test_missing_column_and_bad_id_fail(tmp_path):
    with pytest.raises(SchemaError):
        quality.read_quality(write(tmp_path / "a.csv", {"A1234": {}}, COLUMNS[1:]), "2025")
    with pytest.raises(SchemaError):
        read(tmp_path, {}, aco="B1")


# --- analysis ---


def panel(slope=-10.0, n=250, seed=3, collection="", flip=False, extreme=0):
    """Better quality goes with `slope` fewer admissions per SD; age of data irrelevant."""
    rng = np.random.default_rng(seed)
    years, measures = [], []
    for i in range(n):
        base = rng.normal()
        for y in (2022, 2023, 2024, 2025):
            z = base + rng.normal()
            far = i < extreme
            if far:  # a few ACOs with terrible scores and huge admissions, both swinging together
                z = -2.0 - 22.0 * (y % 2)
            years.append(
                {
                    "aco_id": f"A{i:04d}",
                    "performance_year": y,
                    "track": "BASIC_E",
                    "percent_dual": rng.uniform(0, 0.3),
                    "hcc_agnd_py": rng.normal(1, 0.1),
                    "admissions": 250 + (-40 if far else slope) * z + rng.normal(0, 10),
                    "snf_discharges": rng.normal(45, 5),
                    "ed_visits": rng.normal(600, 40),
                    "ed_visits_admitted": 180.0,
                    "person_years": float(rng.uniform(5000, 50000)),
                    "expenditure_total": 1e8,
                    "benchmark_total": 1e8,
                    "benchmark_minus_expenditure": rng.normal(3e6, 1e6),
                    "mid_year_termination": False,
                }
            )
            measures.append(
                {
                    "period": str(y),
                    "aco_id": f"A{i:04d}",
                    "column": "X",
                    "measure": "X",
                    "collection_type": collection,
                    "lower_is_better": flip,
                    # A level shift between years must not matter.
                    "value": 50 + 5 * (-z if flip else z) + 3 * (y - 2022),
                    "reason": None,
                }
            )
    return pl.DataFrame(years), pl.DataFrame(measures, schema_overrides={"reason": pl.String})


def result(**kw):
    out = quality.associations(*panel(**kw))
    return {(r["outcome"], r["years"]): r for r in out["tests"]}


@pytest.mark.parametrize("flip", [False, True])
def test_recovers_a_known_association_in_levels_and_changes(flip):
    r = result(flip=flip)[("admissions", "2024-2025")]
    # z has SD sqrt(2), so one SD better is 10 * sqrt(2) fewer admissions.
    assert r["estimate"] == pytest.approx(-14.1, abs=1.5)
    assert r["detectable"] and r["change_detectable"] and r["holds_up"]
    assert r["trimmed_detectable"] and r["change_trimmed_detectable"]


def test_nulls_are_listed_and_not_flagged():
    r = result(slope=0.0)
    assert len(r) == len(quality.OUTCOMES) * 2
    assert not any(x["holds_up"] for x in r.values())


def test_a_link_made_by_a_few_extreme_acos_does_not_hold_up():
    r = result(slope=0.0, extreme=3)[("admissions", "2024-2025")]
    assert r["detectable"] and r["change_detectable"]
    assert not r["trimmed_detectable"]
    assert not r["holds_up"]


def test_thin_cells_are_listed_as_untested():
    out = quality.associations(*panel(n=20))
    assert out["tests"] == []
    assert {(u["column"], u["years"], u["n"]) for u in out["untested"]} == {
        ("X", "2022-2023", 40),
        ("X", "2024-2025", 40),
    }


# --- committed outputs ---

TABLE = pl.read_parquet(OUT / "quality_measure.parquet")


@pytest.mark.parametrize(
    ("period", "column", "n"),
    [
        ("2022", "CAHPS_1", 481),
        ("2023", "Measure_484", 197),
        ("2024", "QualityID_236_WI", 391),
        ("2025", "QualityID_236_MedicareCQM", 222),
        ("2025", "QualityID_001_eCQM", 160),
    ],
)
def test_committed_counts(period, column, n):
    d = TABLE.filter((pl.col("period") == period) & (pl.col("column") == column))
    assert d["value"].count() == n
    assert (d["value"].is_null() == d["reason"].is_not_null()).all()


def test_committed_json_matches_parquet():
    for period in quality.PERIODS:
        data = json.loads((OUT / "json" / "quality" / f"{period}.json").read_text())
        for column in quality.columns(period):
            d = TABLE.filter((pl.col("period") == period) & (pl.col("column") == column))
            assert dict(zip(data["aco_id"], data[column], strict=True)) == dict(
                zip(d["aco_id"], d["value"], strict=True)
            )


def test_committed_associations_never_cross_2024_and_count_every_test():
    q = json.loads((OUT / "model_results.json").read_text())["quality_measures"]
    assert {t["years"] for t in q["tests"]} == {"2022-2023", "2024-2025"}
    cells = {(t["column"], t["years"]) for t in q["tests"]}
    cells |= {(u["column"], u["years"]) for u in q["untested"]}
    expected = {
        (c, f"{a}-{b}")
        for a, b in quality.REGIMES
        for c in quality.columns(str(a)) | quality.columns(str(b))
    }
    assert cells == expected
    assert q["n_tests"] == len(q["tests"])
