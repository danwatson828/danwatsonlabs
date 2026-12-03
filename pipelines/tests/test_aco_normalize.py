"""IDs, years, tracks, states. CMS crosswalk and PUF dictionaries: docs/data/aco-sources.md."""

import csv
from datetime import date

import openpyxl
import pytest

from aco import build, normalize
from aco.download import RAW
from aco.normalize import NormalizeError
from aco.results import read_results

CW = {"A67373": "A1001"}
START = date(2012, 7, 1)


def row(period="2024", **kw):
    base = {
        "period": period,
        "source_file": "f.csv",
        "raw_aco_id": "A67373" if period <= "2017" else "A1001",
        "aco_name": "Example ACO",
    }
    if period <= "2015":
        base |= {"track_1": True, "track_2": False, "initial_start_date": START}
    elif period <= "2021":
        base["track_1"] = True
    else:
        base["current_track"] = "EN"
    if period == "2013":
        base.pop("track_1")
        base |= {"earned_savings_2013": 0.0, "owed_losses_2013": None}
    if period in ("2019", "2019A"):
        base["six_month_participation"] = period == "2019A"
    return base | kw


def norm(period="2024", **kw):
    return normalize.normalize_row(row(period, **kw), CW, {})


@pytest.mark.parametrize("period", ["2013", "2017"])
def test_legacy_ids_map_through_the_crosswalk_and_keep_the_raw_id(period):
    out = norm(period)
    assert (out["aco_id"], out["raw_aco_id"]) == ("A1001", "A67373")


def test_unmatched_legacy_id_fails():
    with pytest.raises(NormalizeError, match="A99999"):
        norm("2015", raw_aco_id="A99999")


def test_current_ids_pass_through_even_if_newer_than_the_crosswalk():
    assert norm("2024", raw_aco_id="A5713")["aco_id"] == "A5713"


@pytest.mark.parametrize(
    ("period", "kw", "months"),
    [
        # PY2013 dictionary: 21 months (April 2012 start), 18 (July 2012), 12 (2013).
        ("2013", {"initial_start_date": date(2012, 4, 1)}, 21),
        ("2013", {"initial_start_date": date(2012, 7, 1)}, 18),
        ("2013", {"initial_start_date": date(2013, 1, 1)}, 12),
        ("2019", {"six_month_participation": True}, 6),
        ("2019", {"six_month_participation": False}, 12),
        ("2019A", {}, 6),
        ("2024", {}, 12),
    ],
)
def test_months(period, kw, months):
    assert norm(period, **kw)["months"] == months


def test_unknown_py2013_start_fails():
    with pytest.raises(NormalizeError, match="start"):
        norm("2013", initial_start_date=date(2011, 1, 1))


def test_2019a_is_a_separate_period_of_the_same_year():
    out = norm("2019A")
    assert (out["performance_year"], out["period"]) == (2019, "2019A")


@pytest.mark.parametrize(
    ("period", "regime"),
    [("2013", "2013-2020"), ("2020", "2013-2020"), ("2021", "2021-2023")]
    + [("2023", "2021-2023"), ("2024", "2024+"), ("2025", "2024+")],
)
def test_quality_regime(period, regime):
    assert norm(period)["quality_regime"] == regime


@pytest.mark.parametrize(
    ("period", "kw", "track"),
    [
        ("2013", {"track_2": False}, "TRACK_1"),
        ("2013", {"track_2": True}, "TRACK_2"),
        ("2018", {"track_1": False, "track_1_plus": True}, "TRACK_1_PLUS"),
        ("2020", {"track_1": False, "basic_e": True}, "BASIC_E"),
        ("2020", {"track_1": False, "enhanced": True}, "ENHANCED"),
        ("2024", {"current_track": "B"}, "BASIC_B"),
        ("2024", {"current_track": "EN"}, "ENHANCED"),
    ],
)
def test_track(period, kw, track):
    assert norm(period, **kw)["track"] == track


@pytest.mark.parametrize(
    ("period", "kw"),
    [
        ("2020", {"track_1": False}),
        ("2020", {"track_1": True, "enhanced": True}),
        ("2024", {"current_track": "Z"}),
    ],
)
def test_ambiguous_or_unknown_track_fails(period, kw):
    with pytest.raises(NormalizeError, match="track"):
        norm(period, **kw)


def test_py2013_earned_combines_savings_and_losses():
    assert norm("2013", earned_savings_2013=100.0)["earned_savings_loss"] == 100.0
    out = norm("2013", earned_savings_2013=0.0, owed_losses_2013=-3986552.12)
    assert out["earned_savings_loss"] == -3986552.12


def test_states_become_codes_in_cms_order_and_stay_labelled_by_meaning():
    out = norm("2014", beneficiary_states="New York,  New Jersey")
    assert out["beneficiary_states"] == ["NY", "NJ"]
    assert out["service_area_states"] is None


def test_unknown_state_fails():
    with pytest.raises(NormalizeError, match="Narnia"):
        norm("2014", beneficiary_states="Narnia")


def test_service_area_comes_from_that_years_roster():
    out = normalize.normalize_row(row("2024"), CW, {("2024", "A1001"): "FL, GA"})
    assert out["service_area_states"] == ["FL", "GA"]
    assert out["beneficiary_states"] is None


@pytest.mark.parametrize(
    ("raw", "want"),
    [
        ("Prior SavingsAdjustment", "prior_savings"),
        ("Prior Savings Adjustment", "prior_savings"),
        ("NoAdjustment", "none"),
        ("Regional Adjustment", "regional"),
        ("PopulationAdjustment", "population"),
    ],
)
def test_adjustment_labels(raw, want):
    assert norm(adjustment_category=raw)["adjustment_category"] == want


def test_agreement_type_case():
    assert norm("2020", agreement_type="Re-Entering")["agreement_type"] == "re_entering"


def test_unknown_label_fails():
    with pytest.raises(NormalizeError, match="agreement_type"):
        norm(agreement_type="Mystery")


# --- crosswalk and roster files ---


def xlsx(tmp_path, rows):
    book = openpyxl.Workbook()
    sheet = book.create_sheet("crosswalk")
    for r in [("ACO_ID", "ACO First Agreement Start Date", "ACO_NUM"), *rows]:
        sheet.append(r)
    book.save(tmp_path / "x.xlsx")
    return tmp_path / "x.xlsx"


def test_crosswalk_reads(tmp_path):
    path = xlsx(tmp_path, [("A1001", START, "A67373"), ("A1002", START, "A38665")])
    assert normalize.read_crosswalk(path) == {"A67373": "A1001", "A38665": "A1002"}


@pytest.mark.parametrize(
    "rows",
    [
        [("A1001", START, "A67373"), ("A1002", START, "A67373")],
        [("A1001", START, "A67373"), ("A1001", START, "A38665")],
        [("A1001", START, "bad")],
        [],
    ],
)
def test_crosswalk_rejects_duplicates_bad_ids_and_empty(tmp_path, rows):
    with pytest.raises(NormalizeError):
        normalize.read_crosswalk(xlsx(tmp_path, rows))


def test_roster_reads_only_id_and_service_area(tmp_path):
    path = tmp_path / "r.csv"
    with path.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["aco_id", "aco_service_area", "aco_exec_name", "aco_exec_email"])
        w.writerow(["A1001", "FL, GA", "Pat Example", "pat@example.com"])
    assert normalize.read_roster(path) == {"A1001": "FL, GA"}


# --- outputs ---


def test_name_history_and_latest_name():
    rows = [
        norm("2019", aco_name="Old Name"),
        norm("2019A", aco_name="Old Name"),
        norm("2024", aco_name="New Name"),
    ]
    aco = build.aco_table(rows)[0]
    assert aco["aco_name"] == "New Name"
    assert (aco["first_year"], aco["last_year"]) == (2019, 2024)
    assert [n["name"] for n in aco["names"]] == ["Old Name", "New Name"]


def test_duplicate_aco_period_fails():
    with pytest.raises(ValueError, match="A1001"):
        build.check_unique([norm(), norm()])


def test_build_is_deterministic_and_has_no_contact_data(tmp_path):
    rows = [norm("2024", quality_score=None)]
    missing = {("2024", "A1001", "quality_score"): "suppressed"}
    for out in ("a", "b"):
        build.write(rows, missing, tmp_path / out, inputs={"results_2024": "0" * 64})
    files = {p.name for p in (tmp_path / "a").rglob("*") if p.is_file()}
    assert {"aco_year.parquet", "aco.parquet", "value_status.parquet", "manifest.json"} <= files
    for p in (tmp_path / "a").rglob("*"):
        if p.is_file():
            body = p.read_bytes()
            assert body == (tmp_path / "b" / p.relative_to(tmp_path / "a")).read_bytes()
            assert b"@" not in body or p.suffix == ".parquet"


def test_output_columns_are_an_allowlist():
    banned = ("email", "phone", "exec", "contact", "address", "public_name", "medical_director")
    assert not [c for c in normalize.OUTPUT_FIELDS if any(b in c for b in banned)]
    assert set(norm()) == set(normalize.OUTPUT_FIELDS)


# --- pinned CMS files ---

live = pytest.mark.live


@live
def test_live_crosswalk_agrees_with_rosters_that_list_both_ids():
    cw = normalize.read_crosswalk(RAW / "ssp-aco-id-crosswalk.xlsx")
    checked = 0
    for year in ("2016", "2017", "2018", "2019"):
        with (RAW / f"roster_{year}.csv").open(encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                if r["aco_num"].strip() in cw:
                    assert cw[r["aco_num"].strip()] == r["aco_id"].strip()
                    checked += 1
    assert checked > 1500


@live
def test_live_full_build():
    rows, missing = build.load(RAW)
    assert len(rows) == 5948
    build.check_unique(rows)
    y2022 = [r for r in rows if r["performance_year"] >= 2022]
    assert sum(r["service_area_states"] is None for r in y2022) / len(y2022) < 0.02
    both = {r["aco_id"] for r in rows if r["period"] == "2019"} & {
        r["aco_id"] for r in rows if r["period"] == "2019A"
    }
    assert len(both) == 139
    assert {"2014", "2025"} <= {k[0] for k in missing}


@live
def test_live_six_month_rows_are_the_2019a_continuers():
    """The flag should mark ACOs whose PY2019 stopped on June 30."""
    rows = read_results(RAW / "results_2019.csv", "2019").rows
    later = {r["raw_aco_id"] for r in read_results(RAW / "results_2019a.csv", "2019A").rows}
    flagged = {r["raw_aco_id"] for r in rows if r["six_month_participation"]}
    assert later & {r["raw_aco_id"] for r in rows} <= flagged
