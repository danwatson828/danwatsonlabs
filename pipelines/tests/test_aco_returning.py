"""docs/methods/aco-returning-care.md, on synthetic counties where the truth is known."""

import numpy as np
import polars as pl
import pytest

from aco import returning as rt

YEARS = tuple(range(2014, 2025))


def panel(
    inpatient=0.25, snf=0.25, sickness=0.0, n=900, noise=25.0, seed=5, **change
) -> pl.DataFrame:
    """Counties whose other spend replaces a known share of inpatient and SNF spend."""
    rng = np.random.default_rng(seed)
    size = rng.lognormal(9.6, 0.8, n).clip(5_200)
    out = []
    level = {"ip": rng.normal(2900, 300, n), "snf": rng.normal(900, 150, n)}
    base = rng.normal(8000, 700, n)
    for y in YEARS:
        # A sick year raises everything at once.
        sick = rng.normal(0, 1, n) * sickness
        ip = level["ip"] + sick * 60
        s = level["snf"] + sick * 30
        rest = base - inpatient * level["ip"] - snf * level["snf"] + sick * 90
        rest = rest + rng.normal(0, noise, n)
        if "late_snf" in change and y >= 2022:
            rest = rest + (snf - change["late_snf"]) * level["snf"]
        asc = rng.normal(200, 8, n) + change.get("control", 0) * level["snf"]
        row = {
            "code": [f"{i:05d}" for i in range(n)],
            "state": [f"S{i % 40:02d}" for i in range(n)],
            "year": [y] * n,
            "people": size,
            "total": ip + s + rest,
            "inpatient": ip,
            "snf": s,
            "irf": np.full(n, 300.0),
            "ltch": np.full(n, 70.0),
            "surgery_center": asc,
            "dialysis": np.full(n, 190.0),
            "age": rng.normal(72, 0.3, n),
            "female": rng.normal(0.55, 0.004, n),
            "dual": rng.normal(0.15, 0.004, n),
            "advantage": rng.normal(0.45, 0.01, n),
        }
        out.append(pl.DataFrame(row))
        level["ip"] = level["ip"] + rng.normal(-10, 70, n)
        level["snf"] = level["snf"] + rng.normal(-15, 45, n)
        base = base + rng.normal(150, 60, n)
    return pl.concat(out)


@pytest.mark.parametrize("truth", [0.0, 0.25, 0.5])
@pytest.mark.parametrize("lever", rt.LEVERS)
def test_recovers_a_known_share(truth, lever):
    d = rt.changes(panel(**{lever: truth}))
    assert rt.returned(d)[lever]["estimate"] == pytest.approx(truth, abs=0.03)


def test_each_lever_gets_its_own_share():
    got = rt.returned(rt.changes(panel(inpatient=0.5, snf=0.1)))
    assert got["inpatient"]["estimate"] == pytest.approx(0.5, abs=0.03)
    assert got["snf"]["estimate"] == pytest.approx(0.1, abs=0.03)


def test_sickness_hides_returning_care_and_never_invents_it():
    for lever in rt.LEVERS:
        got = rt.returned(rt.changes(panel(sickness=1.0)))[lever]
        assert got["estimate"] < 0.25 - 0.03


def test_the_interval_covers_the_truth():
    hits = 0
    for seed in range(12):
        got = rt.returned(rt.changes(panel(seed=seed)))["snf"]
        hits += got["low"] <= 0.25 <= got["high"]
    assert hits >= 10


def test_changes_leave_out_the_pandemic_and_small_counties():
    d = panel()
    small = d.with_columns(
        pl.when(pl.col("code") == "00007").then(4_000.0).otherwise(pl.col("people")).alias("people")
    )
    got = rt.changes(small)
    assert sorted(got["year"].unique().to_list()) == [2015, 2016, 2017, 2018, 2019, 2023, 2024]
    assert "00007" not in got["code"].to_list()


def test_a_change_is_never_taken_across_a_missing_year():
    d = panel().filter(~((pl.col("code") == "00003") & (pl.col("year") == 2016)))
    got = rt.changes(d).filter(pl.col("code") == "00003")
    assert sorted(got["year"].to_list()) == [2015, 2018, 2019, 2023, 2024]


def test_a_state_wide_shock_is_not_mistaken_for_returning_care():
    d = panel(snf=0.0).with_columns((pl.col("state").str.slice(1).cast(pl.Int64)).alias("n"))
    shock = (pl.col("year") - 2014) * (pl.col("n") - 20) * 2.0
    d = d.with_columns((pl.col("snf") - shock).alias("snf"), (pl.col("total")).alias("total"))
    assert rt.returned(rt.changes(d))["snf"]["estimate"] == pytest.approx(0.0, abs=0.05)


def test_the_verdict_passes_a_clean_world():
    v = rt.study(panel(snf=0.4), rt.changes(panel(snf=0.4)))["snf"]
    assert all(v["rules"].values()), v["rules"]


def test_a_share_that_changed_over_time_fails():
    d = panel(snf=0.5, late_snf=0.0)
    assert not rt.study(d, rt.changes(d))["snf"]["rules"]["stable"]


def test_a_control_that_moves_with_the_lever_fails():
    d = panel(control=0.2)
    assert not rt.study(d, rt.changes(d))["snf"]["rules"]["negative_control"]


def test_a_disagreeing_second_population_fails():
    d = panel(snf=0.4)
    other = rt.changes(panel(snf=0.0))
    assert not rt.study(d, other)["snf"]["rules"]["another_population"]


def shifted(d: pl.DataFrame, years: int, share: float) -> pl.DataFrame:
    """Other spend also answers the SNF spend of another year."""
    other = d.select("code", pl.col("year") + years, pl.col("snf").alias("other_snf"))
    joined = d.join(other, on=["code", "year"], how="left").with_columns(
        pl.col("other_snf").fill_null(pl.col("snf"))
    )
    return joined.with_columns(
        (pl.col("total") + share * (pl.col("snf") - pl.col("other_snf"))).alias("total")
    ).drop("other_snf")


def test_care_that_returns_later_fails():
    d = shifted(panel(snf=0.5), 1, 0.5)
    v = rt.study(d, rt.changes(d))["snf"]
    assert abs(v["early"]["estimate"] - v["late"]["estimate"]) <= rt.STABLE  # so not that check
    assert not v["rules"]["stable"]


def test_a_lever_that_follows_other_spend_fails():
    d = shifted(panel(snf=0.0), -1, 0.5)
    assert not rt.study(d, rt.changes(d))["snf"]["rules"]["not_backwards"]
    clean = panel(snf=0.0)
    assert rt.study(clean, rt.changes(clean))["snf"]["rules"]["not_backwards"]


def test_noise_fails_precision():
    d = panel(noise=1_500.0)
    assert not rt.study(d, rt.changes(d))["snf"]["rules"]["precise"]


def test_a_hidden_category_drops_only_the_fits_that_need_it():
    d = panel().with_columns(
        pl.when(pl.col("code") < "00300").then(None).otherwise(pl.col("ltch")).alias("ltch")
    )
    assert rt.returned(rt.changes(d))["snf"]["n"] == rt.returned(rt.changes(panel()))["snf"]["n"]
    wide = rt.returned(rt.changes(d, wide_inpatient=True))["snf"]["n"]
    assert wide == rt.returned(rt.changes(panel()))["snf"]["n"] * 2 / 3


def aco(aco_id, year, spend, **more):
    return {
        "aco_id": aco_id,
        "performance_year": year,
        "mid_year_termination": False,
        "expenditure_total": spend * 1_000.0,
        "person_years": 1_000.0,
        "spend_inpatient": 3_000.0,
        "spend_snf": 800.0,
        "assigned_beneficiaries": 1_100.0,
        "beneficiaries_75_84": 330.0,
        "beneficiaries_85_plus": 110.0,
        "beneficiaries_female": 605.0,
        "percent_dual": 0.1,
        **more,
    }


def test_aco_changes_take_consecutive_years_and_whole_years_only():
    d = pl.DataFrame(
        [
            aco("A1", 2022, 12_000.0),
            aco("A1", 2023, 12_500.0, spend_snf=700.0),
            aco("A1", 2025, 12_600.0),
            aco("A2", 2023, 12_000.0),
            aco("A2", 2024, 11_000.0, mid_year_termination=True),
            aco("A3", 2021, 12_000.0),
            aco("A3", 2022, 12_000.0),
        ]
    )
    got = rt.aco_changes(d)
    assert got.select("code", "year").rows() == [("A1", 2023)]
    assert got["snf"].item() == -100.0
    assert got["rest"].item() == pytest.approx(600.0)
    assert got["cluster"].item() == "A1"


def verdict(estimate, low, high, ok=True):
    return {"estimate": estimate, "low": low, "high": high, "rules": {"a": ok}}


BASE = {"low": 0.1, "base": 0.25, "high": 0.5}


def test_the_estimate_may_raise_the_assumption():
    assert rt.decide(verdict(0.4, 0.3, 0.5), BASE) == {"low": 0.3, "base": 0.4, "high": 0.5}


def test_the_estimate_may_never_lower_it():
    assert rt.decide(verdict(0.05, 0.0, 0.1), BASE) == BASE


def test_raising_the_assumption_lowers_neither_end_of_its_range():
    got = rt.decide(verdict(0.3, 0.05, 0.4), BASE)
    assert got == {"low": 0.1, "base": 0.3, "high": 0.5}


def test_a_higher_interval_raises_the_top():
    assert rt.decide(verdict(0.6, 0.5, 0.7), BASE)["high"] == 0.7


def test_a_failed_estimate_changes_nothing():
    assert rt.decide(verdict(0.4, 0.3, 0.5, ok=False), BASE) == BASE


def county_file(path, rows):
    columns = ["YEAR", "BENE_GEO_LVL", "BENE_GEO_DESC", "BENE_GEO_CD", "BENE_AGE_LVL"]
    columns += ["BENES_OM_CNT", *rt.PANEL.values()]
    values = {c: "0.5" for c in rt.PANEL.values()}
    base = {"YEAR": "2016", "BENE_GEO_LVL": "County", "BENE_AGE_LVL": "All", **values}
    out = [{**base, **r} for r in rows]
    pl.DataFrame(out).select(columns).write_csv(path)
    return path


def row(code="01001", place="AL-Autauga", people="6000", **more):
    return {"BENE_GEO_CD": code, "BENE_GEO_DESC": place, "BENES_OM_CNT": people, **more}


def test_reads_counties_of_all_ages_with_enough_people(tmp_path):
    f = county_file(
        tmp_path / "c.csv",
        [
            row(LTCH_MDCR_STDZD_PYMT_PC="*", TOT_MDCR_STDZD_PYMT_PC="9,500.25"),
            row("01003", "AL-Baldwin", "4999"),
            row(BENE_AGE_LVL="65+"),
            row("01", "AL", BENE_GEO_LVL="State"),
            row("01005", "AL-Barbour", YEAR="2013"),
        ],
    )
    got = rt.read_panel(f).to_dicts()
    assert [(g["code"], g["state"], g["year"]) for g in got] == [("01001", "AL", 2016)]
    assert got[0]["ltch"] is None and got[0]["total"] == 9500.25


@pytest.mark.parametrize(
    ("rows", "message"),
    [
        ([row(), row()], "share a county and year"),
        ([row(place="ZZ-Nowhere")], "unknown states"),
        ([row(SNF_MDCR_STDZD_PYMT_PC="n/a")], "unknown values"),
    ],
)
def test_a_file_that_does_not_make_sense_stops_the_build(tmp_path, rows, message):
    with pytest.raises(ValueError, match=message):
        rt.read_panel(county_file(tmp_path / "c.csv", rows))
