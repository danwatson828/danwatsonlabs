"""Per-period schemas. Sources: CMS PUF files and data dictionaries (docs/data/aco-sources.md)."""

import csv
import os

import pytest

from aco import schemas
from aco.download import RAW
from aco.results import SchemaError, read_results
from aco.sources import load_sources

PERIODS = sorted(s.period for s in load_sources() if s.kind == "results")
# Row counts verified 2026-12-02; see docs/prd/aco-pipeline-plan.md.
ROWS = dict(
    zip(
        schemas.PERIODS,
        [220, 333, 392, 432, 472, 548, 475, 205, 513, 475, 482, 453, 476, 472],
        strict=True,
    )
)


def write(tmp_path, period, rows=None, drop=(), extra=(), rename=None):
    header = [c for c in schemas.HEADERS[period] if c not in drop]
    header = [(rename or {}).get(c, c) for c in header] + list(extra)
    path = tmp_path / "r.csv"
    with path.open("w", newline="") as f:
        out = csv.writer(f)
        out.writerow(header)
        for row in rows or []:
            out.writerow([row.get(c, "") for c in header])
    return path


def base(period):
    col = lambda name: schemas.columns(period)[name][0]  # noqa: E731
    return {
        col("raw_aco_id"): "A1001" if period >= "2018" else "A67373",
        col("aco_name"): "Example ACO",
        col("assigned_beneficiaries"): "1000",
        col("person_years"): "990",
        col("benchmark_total"): "10000000",
        col("expenditure_total"): "9500000",
        col("benchmark_minus_expenditure"): "500000",
    } | ({col("savings_rate"): "0.05"} if period == "2025" else {})


def test_every_results_period_has_a_schema():
    assert PERIODS == sorted(schemas.PERIODS) == sorted(ROWS)


@pytest.mark.parametrize("period", schemas.PERIODS)
def test_mapped_columns_exist_in_the_recorded_header(period):
    header = set(schemas.HEADERS[period])
    assert {c for c, _ in schemas.columns(period).values()} <= header


@pytest.mark.parametrize("period", schemas.PERIODS)
def test_required_fields_are_mapped(period):
    assert set(schemas.REQUIRED) <= set(schemas.columns(period))


@pytest.mark.parametrize(
    ("period", "kind"),
    [("2014", "percent"), ("2016", "fraction"), ("2019", "fraction"), ("2019A", "percent")]
    + [("2020", "fraction"), ("2024", "percent"), ("2025", "fraction")],
)
def test_savings_rate_unit_is_declared_per_period(period, kind):
    assert schemas.columns(period)["savings_rate"][1] == kind


@pytest.mark.parametrize(
    ("period", "kind"),
    [("2014", "score_fraction"), ("2015", "score_100"), ("2018", "score_fraction")]
    + [("2019", "score_100"), ("2024", "score_100"), ("2025", "score_fraction")],
)
def test_quality_unit_is_declared_per_period(period, kind):
    assert schemas.columns(period)["quality_score"][1] == kind


def test_posregadj_is_a_flag_through_2021_then_dollars():
    # 2021 dictionary: 0/1 flag. 2022 and 2023: "Value of the aggregate regional adjustment".
    assert schemas.columns("2021")["regional_adjustment_positive"] == ("PosRegAdj", "flag")
    assert "regional_adjustment" not in schemas.columns("2021")
    for period in ("2022", "2023"):
        assert schemas.columns(period)["regional_adjustment"] == ("PosRegAdj", "number")
        assert "regional_adjustment_positive" not in schemas.columns(period)
    assert schemas.columns("2024")["regional_adjustment"] == ("RegAdj", "number")


def test_py2013_uses_its_own_payment_columns():
    cols = schemas.columns("2013")
    assert cols["earned_savings_2013"][0] == "EarnShrSavings"
    assert cols["owed_losses_2013"][0] == "OweLosses"
    assert "earned_savings_loss" not in cols


def test_reads_a_row_with_lineage_and_missing_reasons(tmp_path):
    path = write(tmp_path, "2024", [base("2024") | {"QualScore": "*", "Sav_rate": "5.00"}])
    result = read_results(path, "2024")
    row = result.rows[0]
    assert row["savings_rate"] == pytest.approx(0.05)
    assert row["quality_score"] is None
    assert result.missing[("A1001", "quality_score")] == "suppressed"
    assert (row["period"], row["source_file"]) == ("2024", "r.csv")


def test_missing_column_fails(tmp_path):
    with pytest.raises(SchemaError, match="Sav_rate"):
        read_results(write(tmp_path, "2024", [base("2024")], drop=["Sav_rate"]), "2024")


def test_renamed_column_fails(tmp_path):
    path = write(tmp_path, "2024", [base("2024")], rename={"Sav_rate": "SavingsRate"})
    with pytest.raises(SchemaError, match="Sav_rate"):
        read_results(path, "2024")


def test_new_column_is_reported_not_dropped_silently(tmp_path):
    path = write(tmp_path, "2024", [base("2024")], extra=["Brand_New"])
    assert read_results(path, "2024").new_columns == ["Brand_New"]


def test_duplicate_header_fails(tmp_path):
    with pytest.raises(SchemaError, match="duplicate"):
        read_results(write(tmp_path, "2024", [base("2024")], extra=["N_AB"]), "2024")


def test_ragged_row_fails(tmp_path):
    path = write(tmp_path, "2024", [base("2024")])
    path.write_text(path.read_text() + "A1002,short\n")
    with pytest.raises(SchemaError, match="line 3"):
        read_results(path, "2024")


def test_duplicate_aco_fails(tmp_path):
    with pytest.raises(SchemaError, match="A1001"):
        read_results(write(tmp_path, "2024", [base("2024")] * 2), "2024")


def test_empty_file_fails(tmp_path):
    with pytest.raises(SchemaError, match="no rows"):
        read_results(write(tmp_path, "2024"), "2024")


def test_required_value_missing_fails(tmp_path):
    path = write(tmp_path, "2024", [base("2024") | {"N_AB": "*"}])
    with pytest.raises(SchemaError, match="assigned_beneficiaries"):
        read_results(path, "2024")


def test_bad_value_names_the_field_and_aco(tmp_path):
    path = write(tmp_path, "2024", [base("2024") | {"QualScore": "oops"}])
    with pytest.raises(SchemaError, match="A1001.*QualScore"):
        read_results(path, "2024")


@pytest.mark.parametrize("bad", ["B1001", "A67373", "A1", ""])
def test_id_format_is_enforced_per_era(tmp_path, bad):
    path = write(tmp_path, "2024", [base("2024") | {"ACO_ID": bad}])
    with pytest.raises(SchemaError):
        read_results(path, "2024")


# --- pinned CMS files: run locally with `pytest -m live` after aco.download ---

live = pytest.mark.live


@pytest.fixture(scope="module")
def real():
    files = {s.period: RAW / s.filename for s in load_sources() if s.kind == "results"}
    if not all(p.exists() for p in files.values()):
        if os.environ.get("CI"):
            pytest.skip("raw files are not in CI")
        pytest.fail("run `uv run python -m aco.download` first")
    return {p: read_results(f, p) for p, f in files.items()}


@live
@pytest.mark.parametrize("period", schemas.PERIODS)
def test_live_rows_and_no_new_columns(real, period):
    assert len(real[period].rows) == ROWS[period]
    assert real[period].new_columns == []


@live
@pytest.mark.parametrize("period", [p for p in schemas.PERIODS if p != "2013"])
def test_live_savings_rate_agrees_with_dollars(real, period):
    """Independent check on declared units: rate = (benchmark - spend) / benchmark."""
    for r in real[period].rows:
        want = r["benchmark_minus_expenditure"] / r["benchmark_total"]
        assert r["savings_rate"] == pytest.approx(want, abs=0.000051), r["raw_aco_id"]


@live
@pytest.mark.parametrize("period", schemas.PERIODS)
def test_live_benchmark_identity(real, period):
    for r in real[period].rows:
        diff = r["benchmark_total"] - r["expenditure_total"]
        assert diff == pytest.approx(r["benchmark_minus_expenditure"], abs=1.01), r["raw_aco_id"]


@live
@pytest.mark.parametrize("period", schemas.PERIODS)
def test_live_ranges(real, period):
    for r in real[period].rows:
        for field, lo, hi in schemas.RANGES:
            if r.get(field) is not None:
                assert lo <= r[field] <= hi, (r["raw_aco_id"], field, r[field])


@live
def test_live_golden_totals_match_cms(real):
    # CMS PY2025 fact sheet (2026-11-17): 472 ACOs, 80% earned, $4.9B, 13 owed $23M, $2.5B net.
    rows = real["2025"].rows
    earned = [r["earned_savings_loss"] for r in rows]
    assert sum(e > 0 for e in earned) == 379
    assert sum(e < 0 for e in earned) == 13
    assert sum(e for e in earned if e < 0) == pytest.approx(-22_696_987)
    net = sum(r["benchmark_minus_expenditure"] for r in rows) - sum(earned)
    assert net == pytest.approx(2_514_662_522)
    rows = real["2024"].rows
    assert sum(r["earned_savings_loss"] for r in rows) == pytest.approx(4_122_484_301)


# Care use, spending by setting, the clinician network and the people served. Names and meanings:
# CMS PY2024 data dictionary (UPDATE-DD-Medicare_SSP-PY_Financial_and_Quality_Results_2024_Rerun_
# 20250925.pdf), pages 19-25. The "P_EM_*" columns are primary care services by who gave them, not
# all visits; CapAnn_AmbPay is ambulance spending inside Part B (CapAnn_PB), not a separate setting.
DEEP_DIVE = {
    "admissions_short_term": "ADM_S_Trm",
    "admissions_long_term": "ADM_L_Trm",
    "admissions_rehab": "ADM_Rehab",
    "admissions_psych": "ADM_Psych",
    "ct_events": "P_CT_VIS",
    "mri_events": "P_MRI_VIS",
    "primary_care_services": "P_EM_Total",
    "primary_care_specialist": "P_EM_SP_Vis",
    "primary_care_np_pa": "P_Nurse_Vis",
    "primary_care_fqhc_rhc": "P_FQHC_RHC_Vis",
    "spend_inpatient_short_term": "CapAnn_INP_S_trm",
    "spend_inpatient_long_term": "CapAnn_INP_L_trm",
    "spend_inpatient_rehab": "CapAnn_INP_Rehab",
    "spend_inpatient_psych": "CapAnn_INP_Psych",
    "spend_hospice": "CapAnn_HSP",
    "spend_home_health": "CapAnn_HHA",
    "spend_dme": "CapAnn_DME",
    "spend_ambulance": "CapAnn_AmbPay",
    "clinicians_pcp": "N_PCP",
    "clinicians_specialist": "N_Spec",
    "clinicians_np": "N_NP",
    "clinicians_pa": "N_PA",
    "clinicians_cns": "N_CNS",
    "critical_access_hospitals": "N_CAH",
    "fqhcs": "N_FQHC",
    "rural_health_clinics": "N_RHC",
    "eta_hospitals": "N_ETA",
    "other_facilities": "N_Fac_Other",
    "beneficiaries_male": "N_Ben_Male",
    "beneficiaries_white": "N_Ben_Race_White",
    "beneficiaries_black": "N_Ben_Race_Black",
    "beneficiaries_asian": "N_Ben_Race_Asian",
    "beneficiaries_hispanic": "N_Ben_Race_Hisp",
    "beneficiaries_native": "N_Ben_Race_Native",
    "beneficiaries_other_race": "N_Ben_Race_Other",
}


@pytest.mark.parametrize("period", schemas.PERIODS)
def test_care_use_network_and_population_columns_are_mapped_every_period(period):
    found = schemas.columns(period)
    for field, column in DEEP_DIVE.items():
        # Some years write column names in lower case; matching ignores case.
        assert (found[field][0].lower(), found[field][1]) == (column.lower(), "number"), field


def test_columns_cms_added_later_start_when_they_did():
    # N_Hosp from PY2018; unknown race from PY2022; age bands and sex in every file.
    assert "hospitals" not in schemas.columns("2017")
    assert schemas.columns("2018")["hospitals"] == ("N_Hosp", "number")
    assert "beneficiaries_unknown_race" not in schemas.columns("2021")
    assert schemas.columns("2022")["beneficiaries_unknown_race"] == ("N_Ben_Race_Unknown", "number")
