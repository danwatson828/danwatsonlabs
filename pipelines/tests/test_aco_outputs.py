"""The committed dataset in data/aco. No raw files needed, so this runs in CI.

Golden totals: CMS PY2024 (July 2026 revision) and PY2025 results files; net program savings
reproduce CMS's published $2.5 billion for PY2025 (PY2025 fact sheet, docs/data/aco-sources.md).
"""

import json
import re

import polars as pl
import pytest

from aco.download import RAW

OUT = RAW.parents[3] / "data" / "aco"
CONTACT = re.compile(r"@|\(?\b\d{3}\)?[-. ]+\d{3}[-. ]\d{4}\b")
YEARS = pl.read_parquet(OUT / "aco_year.parquet")


@pytest.mark.parametrize(
    ("period", "rows"),
    [
        ("2013", 220),
        ("2014", 333),
        ("2015", 392),
        ("2016", 432),
        ("2017", 472),
        ("2018", 548),
        ("2019", 475),
        ("2019A", 205),
        ("2020", 513),
        ("2021", 475),
        ("2022", 482),
        ("2023", 453),
        ("2024", 476),
        ("2025", 472),
    ],
)
def test_row_counts(period, rows):
    assert YEARS.filter(pl.col("period") == period).height == rows


@pytest.mark.parametrize(
    ("period", "earned", "owing", "owed", "net_to_medicare"),
    [("2024", 360, 16, -19_966_437, 2_491_835_204), ("2025", 379, 13, -22_696_987, 2_514_662_522)],
)
def test_golden_totals(period, earned, owing, owed, net_to_medicare):
    df = YEARS.filter(pl.col("period") == period)
    pay = df["earned_savings_loss"]
    assert ((pay > 0).sum(), (pay < 0).sum()) == (earned, owing)
    assert pay.filter(pay < 0).sum() == owed
    assert df["benchmark_minus_expenditure"].sum() - pay.sum() == net_to_medicare


def test_no_contact_details_in_any_output():
    """Roster files carry named contacts, emails and phones; none may be published."""
    for path in OUT.rglob("*.json"):
        if path.name != "manifest.json":
            assert not CONTACT.search(path.read_text()), path
    for path in OUT.glob("*.parquet"):
        for row in pl.read_parquet(path).iter_rows():
            for value in row:
                parts = value if isinstance(value, list) else [value]
                assert not any(isinstance(v, str) and CONTACT.search(v) for v in parts), path


def test_json_matches_parquet():
    assert {p.stem for p in (OUT / "json").glob("20*.json")} == set(YEARS["period"])
    for path in (OUT / "json").glob("20*.json"):
        data = json.loads(path.read_text())
        df = YEARS.filter(pl.col("period") == path.stem)
        for name in ("aco_id", "benchmark_minus_expenditure", "earned_savings_loss"):
            assert data[name] == df[name].to_list(), (path.stem, name)


# --- citations and missing reasons, for readers of the JSON ---


def test_every_number_can_be_traced_to_the_column_cms_published():
    fields = json.loads((OUT / "json" / "fields.json").read_text())
    # Names and years checked against the CMS dictionaries (docs/data/aco-sources.md).
    assert fields["2025"]["savings_rate"] == "Sav_rate"
    assert fields["2014"]["person_years"] == "N_AB_Year"
    assert fields["2015"]["person_years"] == "N_AB_Year_PY"
    assert fields["2023"]["regional_adjustment"] == "PosRegAdj"
    assert fields["2024"]["regional_adjustment"] == "RegAdj"
    assert fields["2013"]["earned_savings_loss"] == "EarnShrSavings, OweLosses"
    for period, names in fields.items():
        data = json.loads((OUT / "json" / f"{period}.json").read_text())
        numeric = {
            k
            for k, v in data.items()
            if k not in ("performance_year", "months")
            and any(isinstance(x, (int, float)) and not isinstance(x, bool) for x in v)
        }
        assert numeric <= names.keys(), period


def test_a_missing_value_keeps_its_reason_in_json():
    missing = json.loads((OUT / "json" / "missing.json").read_text())
    status = pl.read_parquet(OUT / "value_status.parquet")
    rebuilt = {
        (p, a, f, why)
        for p, by_field in missing.items()
        for f, by_reason in by_field.items()
        for why, ids in by_reason.items()
        for a in ids
    }
    assert rebuilt == set(status.select("period", "aco_id", "field", "reason").rows())


MARKET = pl.read_parquet(OUT / "aco_market.parquet")


def test_every_aco_has_a_market_in_the_years_cms_covers():
    # County files: PY2022-24 (docs/methods/aco-market.md).
    key = ["aco_id", "performance_year"]
    years = YEARS.filter(pl.col("performance_year").is_in([2022, 2023, 2024])).select(key)
    assert MARKET.select(key).sort(key).equals(years.sort(key))


def test_most_of_an_acos_people_are_in_counties_with_rates():
    covered = [c for c in MARKET.columns if c.startswith("covered_")]
    assert all(MARKET[c].max() <= 1.001 for c in covered)
    assert all((MARKET[c] >= 0.9).mean() > 0.97 for c in covered)


def test_state_shares_add_to_one():
    total = MARKET["state_shares"].list.eval(pl.element().struct.field("share")).list.sum()
    assert total.min() == pytest.approx(1) and total.max() == pytest.approx(1)


def test_market_verdicts_match_the_write_up():
    # docs/methods/aco-market.md, Results.
    got = json.loads((OUT / "model_results.json").read_text())["market"]["measures"]
    flags = {m: (v["shown"], v["may_split"], v["may_lag"]) for m, v in got.items()}
    assert flags == {
        "admissions": (True, False, True),
        "snf_discharges": (True, False, True),
        "snf_length_of_stay": (True, True, False),
        "ed_visits": (False, False, False),
        "spend_total": (False, False, False),
        # Part 2's spending by setting, under the same rules.
        "spend_inpatient_short_term": (False, False, False),
        "spend_snf": (True, False, True),
        "spend_outpatient": (True, True, True),
        "spend_home_health": (True, True, True),
        "spend_hospice": (True, True, True),
    }
    # Everything passed the rules set in advance; the added ones took three away.
    assert all(all(v["rules"].values()) for v in got.values())
    failed = {m: [k for k, ok in v["added_rules"].items() if not ok] for m, v in got.items()}
    for m in ("ed_visits", "spend_total", "spend_inpatient_short_term"):
        assert failed[m] == ["without_itself"]


def test_expected_for_patients_and_market_matches_the_write_up():
    # docs/methods/aco-market.md, part 2, Results: (shown, may be a year old).
    got = json.loads((OUT / "model_results.json").read_text())["market"]["expected"]
    flags = {m: (v["shown"], v["may_lag"]) for m, v in got.items()}
    assert flags == {
        "admissions": (True, True),
        "snf_discharges": (True, True),
        "snf_length_of_stay": (True, False),
        "spend_snf": (False, False),
        "spend_outpatient": (True, True),
        "spend_home_health": (False, False),
        "spend_hospice": (False, False),
    }
    failed = {m: [k for k, ok in v["rules"].items() if not ok] for m, v in got.items()}
    for m in ("spend_snf", "spend_home_health", "spend_hospice"):
        assert failed[m] == ["fair_by_group", "every_split"]


def test_market_json_holds_expected_rates_only_where_part_2_passed():
    tables = json.loads((OUT / "market.json").read_text())
    for year, t in tables.items():
        allowed = {"admissions", "snf_discharges", "spend_outpatient"}
        if year != "2025":
            allowed.add("snf_length_of_stay")
        assert set(t["expected"]) == allowed, year
        for rates in t["expected"].values():
            assert len(rates) == len(t["aco_id"])
            assert sum(v is not None for v in rates) > 0.8 * len(rates)


COUNTIES = pl.read_parquet(OUT / "county_spend.parquet")


def test_county_spend_covers_every_year_and_only_large_enough_counties():
    # docs/methods/aco-returning-care.md, Data.
    assert sorted(COUNTIES["year"].unique()) == list(range(2014, 2025))
    assert COUNTIES["people"].min() >= 5_000
    assert COUNTIES.height == COUNTIES.unique(["code", "year"]).height == 13_752
    # Inpatient and SNF are parts of the total everywhere, so everything else is never negative.
    rest = COUNTIES["total"] - COUNTIES["inpatient"] - COUNTIES["snf"]
    assert rest.null_count() == 0 and rest.min() > 0


def test_returning_care_verdicts_match_the_write_up():
    # docs/methods/aco-returning-care.md, Results. Neither lever may move the assumption.
    got = json.loads((OUT / "model_results.json").read_text())["returning_care"]
    failed = {n: [k for k, ok in v["rules"].items() if not ok] for n, v in got["levers"].items()}
    assert failed == {"inpatient": ["another_population"], "snf": ["not_noise"]}
    estimates = {n: round(v["estimate"], 2) for n, v in got["levers"].items()}
    assert estimates == {"inpatient": -0.33, "snf": -0.04}
    assert all(v["range"] == got["assumed"] for v in got["levers"].values())


def test_the_assumption_tested_is_the_one_the_app_uses():
    engine = (OUT.parents[1] / "packages" / "mssp-rules" / "src" / "scenario.ts").read_text()
    found = re.search(
        r"DEFAULT_OFFSET\b[^=]*=\s*\{\s*low:\s*([\d.]+),\s*base:\s*([\d.]+),\s*high:\s*([\d.]+)",
        engine,
    )
    assumed = json.loads((OUT / "model_results.json").read_text())["returning_care"]["assumed"]
    assert dict(zip(("low", "base", "high"), map(float, found.groups()), strict=True)) == assumed


def test_gap_closing_verdicts_match_the_write_up():
    # docs/methods/aco-gap-closing.md, Results. Every lever passes; reaching all is rarer than luck.
    got = json.loads((OUT / "model_results.json").read_text())["gap_closing"]
    assert {n: v["rules"] for n, v in got["levers"].items()} == {
        n: {"stable": True, "same_peers": True} for n in got["levers"]
    }
    assert got["shown_beside_upside"]
    one = got["every_lever"]["horizons"]["1"]
    assert (one["reached"], one["followed"], one["left"]) == (8, 1_208, 165)
    for h in got["every_lever"]["horizons"].values():
        assert h["reached"] / h["followed"] <= h["beyond_chance"]["backward_reached_share"]
    shown = [
        b["shown"]
        for v in got["levers"].values()
        for h in v["horizons"].values()
        for b in h["bands"]
    ]
    assert (sum(shown), len(shown)) == (36, 48)


# --- care use, network and population (PY2024 data dictionary, pages 18-25) ---

RECENT = YEARS.filter(pl.col("performance_year") >= 2022)


def _close(a: pl.Series, b: pl.Series, tolerance: float) -> bool:
    ok = (a - b).abs() <= tolerance * b.abs() + 1
    return bool(ok.fill_null(True).all())


def test_primary_care_services_split_by_clinician_adds_to_the_total():
    # P_EM_Total counts primary care services from any clinician; the four kinds partition it.
    parts = (
        RECENT["primary_care_visits"]
        + RECENT["primary_care_specialist"]
        + RECENT["primary_care_np_pa"]
        + RECENT["primary_care_fqhc_rhc"]
    )
    assert _close(parts, RECENT["primary_care_services"], 0.001)


def test_admission_kinds_cover_most_admissions_and_never_more():
    # ADM counts discharges from more hospital types than the four kinds (dictionary p.21 lists
    # extra CCN ranges), so the kinds add to at most the total, give or take rounding of 4 rates.
    parts = (
        RECENT["admissions_short_term"]
        + RECENT["admissions_long_term"]
        + RECENT["admissions_rehab"]
        + RECENT["admissions_psych"]
    )
    assert ((parts - RECENT["admissions"]) <= 2).fill_null(True).all()
    assert ((parts / RECENT["admissions"]) >= 0.9).fill_null(True).all()


def test_race_sex_and_age_counts_each_add_to_assigned_beneficiaries():
    race = sum(
        RECENT[f"beneficiaries_{k}"]
        for k in ("white", "black", "asian", "hispanic", "native", "other_race", "unknown_race")
    )
    sex = RECENT["beneficiaries_male"] + RECENT["beneficiaries_female"]
    age = sum(RECENT[f"beneficiaries_{k}"] for k in ("under_65", "65_74", "75_84", "85_plus"))
    for total in (race, sex, age):
        assert _close(total, RECENT["assigned_beneficiaries"], 0.001)


def test_spending_by_setting_adds_to_total_spending_within_truncation():
    # Each setting is truncated on its own (dictionary p.19), so they don't add exactly. Ambulance
    # is inside Part B, so it is left out of the sum.
    parts = sum(
        RECENT[f"spend_{k}"]
        for k in ("inpatient", "hospice", "snf", "outpatient", "part_b", "home_health", "dme")
    )
    ok = RECENT.filter(pl.col("expenditure_per_capita") > 0)
    ratio = parts.filter(RECENT["expenditure_per_capita"] > 0) / ok["expenditure_per_capita"]
    assert ratio.min() > 0.95 and ratio.max() < 1.07
    assert (RECENT["spend_ambulance"] <= RECENT["spend_part_b"]).fill_null(True).all()


SOURCES = json.loads((OUT / "savings_sources.json").read_text())


def test_savings_pieces_add_up_to_each_acos_savings():
    # docs/methods/aco-savings-sources.md, Part 1: accounting, so the pieces sum exactly (to the
    # rounding of six significant digits).
    for year, t in SOURCES["years"].items():
        for i, split in enumerate(t["split"]):
            total = t["benchmark"][i] - t["spending"][i]
            if split:
                got = t["adjustment"][i] + t["risk"][i] + t["own"][i]
                assert t["rest"][i] is None
            elif t["adjustment"][i] is not None:
                got = t["adjustment"][i] + t["rest"][i]
                assert t["risk"][i] is None and t["own"][i] is None
            else:
                continue
            assert got == pytest.approx(total, abs=0.5), (year, t["aco_id"][i])


def test_savings_sources_verdicts_match_the_write_up():
    got = json.loads((OUT / "model_results.json").read_text())["savings_sources"]
    # P2 holds in every group but PY2025's 2024 and 2025 starts.
    failed = {(g["year"], g["start"]) for g in got["groups"] if g["checked"] and not g["passes"]}
    assert failed == {(2025, "2024-01-01"), (2025, "2025-01-01")}
    years = got["years"]
    assert {y: v["split"] for y, v in years.items()} == {
        "2022": 479,
        "2023": 447,
        "2024": 469,
        "2025": 135,
    }
    for y in ("2022", "2023", "2024"):
        assert years[y]["pieces"]["main"] == "share_own"
        tq = years[y]["top_quarter"]["pieces"]
        assert tq["share_adjustment"]["differs"] and tq["share_own"]["differs"]
        # Within a state, money for its patients isn't what separates savers.
        assert years[y]["money_or_spending"]["within_state"]["main"] == "thrift"
    assert years["2025"]["money_or_spending"]["all"]["main"] is None


def test_year_over_year_verdicts_match_the_write_up():
    # docs/methods/aco-savings-sources.md, Part 4.
    yoy = json.loads((OUT / "model_results.json").read_text())["savings_sources"]["year_over_year"]
    assert {y: v["persist"]["rate"]["verdict"] for y, v in yoy.items()} == dict.fromkeys(
        ("2023", "2024", "2025"), "strongly"
    )
    assert yoy["2025"]["persist"]["past"]["verdict"] == "weakly"
    assert all(v["stay_on_top"]["beats_chance"] for v in yoy.values())
    # Too few renewals in PY2023 to report Q7 or Q8.
    assert yoy["2023"]["new_agreement"] is None
    assert yoy["2023"]["adjustment_after_saving"] is None
    assert not yoy["2024"]["new_agreement"]["costs_savings"]
    assert yoy["2025"]["new_agreement"]["costs_savings"]
    for y in ("2024", "2025"):
        assert yoy[y]["new_agreement"]["carried_by"] == ["adjustment", "past"]
        assert yoy[y]["adjustment_after_saving"]["low"] > 0.5
