"""Where an ACO's people live, and what Medicare use looks like there.

County file: CMS, Number of ACO Assigned Beneficiaries by County (dictionary 2024).
Rates: CMS, Medicare Geographic Variation by National, State & County (methods paper, May 2026).
"""

import polars as pl
import pytest

from aco import market

HEADER = (
    "Year,ACO_ID,State_Name,County_Name,State_ID,County_ID,AB_Psn_Yrs_ESRD,AB_Psn_Yrs_DIS,"
    "AB_Psn_Yrs_AGDU,AB_Psn_Yrs_AGND,Tot_AB_Psn_Yrs,Tot_AB"
)


def county_file(tmp_path, *rows, year="2024"):
    path = tmp_path / f"c{year}.csv"
    lines = [f"{year},{aco},{state},{county},1,0,.,*,*,*,{py},9" for aco, state, county, py in rows]
    path.write_text("\n".join([HEADER, *lines]) + "\n")
    return path


def rate(level, place, benes="100", ip="200", ed="600", snf="60", days="1200", spend="10000"):
    return {
        "YEAR": "2024",
        "BENE_GEO_LVL": level,
        "BENE_GEO_DESC": place,
        "BENE_AGE_LVL": "All",
        "BENES_OM_CNT": benes,
        "IP_CVRD_STAYS_PER_1000_BENES": ip,
        "ER_VISITS_PER_1000_BENES": ed,
        "SNF_CVRD_STAYS_PER_1000_BENES": snf,
        "SNF_CVRD_DAYS_PER_1000_BENES": days,
        "TOT_MDCR_PYMT_PC": spend,
    }


def rates_file(tmp_path, *rows):
    path = tmp_path / "rates.csv"
    pl.DataFrame(list(rows)).write_csv(path)
    return path


def build(tmp_path, counties, rates, person_years):
    return market.build(
        market.read_counties(county_file(tmp_path, *counties), 2024),
        market.read_rates(rates_file(tmp_path, *rates), [2024]),
        pl.DataFrame(
            {
                "aco_id": list(person_years),
                "performance_year": [2024] * len(person_years),
                "person_years": [float(v) for v in person_years.values()],
            }
        ),
    )


def test_market_rate_is_weighted_by_where_the_acos_people_live(tmp_path):
    out = build(
        tmp_path,
        [("A1", "OHIO", "ADAMS", "30"), ("A1", "OHIO", "ALLEN", "10")],
        [rate("County", "OH-Adams", ip="200"), rate("County", "OH-Allen", ip="400")],
        {"A1": 40},
    )
    assert out["market_admissions"].to_list() == [250.0]
    assert out["covered_admissions"].to_list() == [1.0]


def test_hidden_counties_are_left_out_and_lower_coverage(tmp_path):
    # The county file hides counts of 1-10 with *.
    out = build(
        tmp_path,
        [("A1", "OHIO", "ADAMS", "30"), ("A1", "OHIO", "ALLEN", "*")],
        [rate("County", "OH-Adams", ip="200"), rate("County", "OH-Allen", ip="400")],
        {"A1": 40},
    )
    assert out["market_admissions"].to_list() == [200.0]
    assert out["covered_admissions"].to_list() == [0.75]


def test_a_hidden_rate_lowers_coverage_for_that_measure_only(tmp_path):
    out = build(
        tmp_path,
        [("A1", "OHIO", "ADAMS", "30"), ("A1", "OHIO", "ALLEN", "10")],
        [rate("County", "OH-Adams"), rate("County", "OH-Allen", snf="*", days="*")],
        {"A1": 40},
    )
    assert out["covered_snf_discharges"].to_list() == [0.75]
    assert out["covered_admissions"].to_list() == [1.0]


def test_length_of_stay_is_days_over_stays_not_a_mean_of_ratios(tmp_path):
    out = build(
        tmp_path,
        [("A1", "OHIO", "ADAMS", "10"), ("A1", "OHIO", "ALLEN", "10")],
        [
            rate("County", "OH-Adams", snf="100", days="2000"),
            rate("County", "OH-Allen", snf="50", days="2500"),
        ],
        {"A1": 20},
    )
    assert out["market_snf_length_of_stay"].to_list() == [pytest.approx(4500 / 150)]


def test_connecticut_dc_and_puerto_rico_use_the_state_rate(tmp_path):
    # The rates file has Connecticut's planning regions, not its counties, and no DC or PR counties.
    out = build(
        tmp_path,
        [
            ("A1", "CONNECTICUT", "HARTFORD", "30"),
            ("A1", "CONNECTICUT", "TOLLAND", "20"),
            ("A1", "DISTRICT OF COLUMBIA", "DISTRICT OF COLUMBIA", "50"),
        ],
        [
            rate("County", "CT-Capitol", ip="999"),
            rate("State", "CT", ip="250"),
            rate("State", "DC", ip="230"),
        ],
        {"A1": 100},
    )
    assert out["market_admissions"].to_list() == [pytest.approx(240.0)]


def test_own_share_is_the_acos_part_of_its_markets_people(tmp_path):
    # 60 of 100 people in Adams, 10 of 100 in Allen, weighted by its own person-years.
    out = build(
        tmp_path,
        [("A1", "OHIO", "ADAMS", "60"), ("A1", "OHIO", "ALLEN", "10")],
        [rate("County", "OH-Adams"), rate("County", "OH-Allen")],
        {"A1": 70},
    )
    assert out["own_share"].to_list() == [pytest.approx((60 * 0.6 + 10 * 0.1) / 70)]


def test_state_shares_add_to_one(tmp_path):
    out = build(
        tmp_path,
        [("A1", "OHIO", "ADAMS", "30"), ("A1", "INDIANA", "ADAMS", "10")],
        [rate("County", "OH-Adams"), rate("County", "IN-Adams")],
        {"A1": 40},
    )
    assert out["state_shares"].to_list() == [
        [{"state": "IN", "share": 0.25}, {"state": "OH", "share": 0.75}]
    ]


@pytest.mark.parametrize(
    ("in_county_file", "in_rates_file"),
    [
        ("COLONIAL HEIGHTS CIT", "VA-Colonial Heights City"),  # cut to 20 characters
        ("Fairfax City", "VA-Fairfax City"),
        ("ISLE OF WIGHT", "VA-Isle of Wight"),
    ],
)
def test_names_match_across_case_and_truncation(tmp_path, in_county_file, in_rates_file):
    out = build(
        tmp_path,
        [("A1", "Virginia", in_county_file, "30")],
        [rate("County", in_rates_file, ip="321"), rate("County", "VA-Fairfax", ip="1")],
        {"A1": 30},
    )
    assert out["market_admissions"].to_list() == [321.0]


def test_virginia_cities_are_not_their_counties(tmp_path):
    out = build(
        tmp_path,
        [("A1", "VIRGINIA", "FAIRFAX", "30")],
        [rate("County", "VA-Fairfax", ip="200"), rate("County", "VA-Fairfax City", ip="900")],
        {"A1": 30},
    )
    assert out["market_admissions"].to_list() == [200.0]


def test_renamed_counties_are_listed_not_guessed(tmp_path):
    out = build(
        tmp_path,
        [("A1", "SOUTH DAKOTA", "SHANNON (OGLALA LAKO", "30")],
        [rate("County", "SD-Oglala Lakota", ip="210")],
        {"A1": 30},
    )
    assert out["market_admissions"].to_list() == [210.0]


def test_an_unknown_county_fails_the_build(tmp_path):
    with pytest.raises(ValueError, match="OH Atlantis"):
        build(
            tmp_path,
            [("A1", "OHIO", "Atlantis", "30")],
            [rate("County", "OH-Adams")],
            {"A1": 30},
        )


def test_an_unknown_state_fails_the_build(tmp_path):
    with pytest.raises(ValueError, match="Narnia"):
        market.read_counties(county_file(tmp_path, ("A1", "Narnia", "Lamp Post", "30")), 2024)


def test_territories_without_rates_only_lower_coverage(tmp_path):
    out = build(
        tmp_path,
        [("A1", "OHIO", "ADAMS", "30"), ("A1", "GUAM", "UNKNOWN", "10")],
        [rate("County", "OH-Adams")],
        {"A1": 40},
    )
    assert out["covered_admissions"].to_list() == [0.75]


def test_a_new_missing_token_fails_instead_of_reading_as_hidden(tmp_path):
    with pytest.raises(ValueError, match="suppressed"):
        market.read_counties(county_file(tmp_path, ("A1", "OHIO", "ADAMS", "suppressed")), 2024)


def test_the_wrong_year_fails(tmp_path):
    with pytest.raises(ValueError, match="2023"):
        market.read_counties(
            county_file(tmp_path, ("A1", "OHIO", "ADAMS", "30"), year="2023"), 2024
        )


def test_aco_missing_from_the_results_file_fails(tmp_path):
    with pytest.raises(ValueError, match="A9"):
        build(tmp_path, [("A9", "OHIO", "ADAMS", "30")], [rate("County", "OH-Adams")], {"A1": 30})
