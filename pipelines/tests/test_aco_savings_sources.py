"""Where an ACO's savings come from (docs/methods/aco-savings-sources.md).

Risk cap cases are CMS, Shared Savings and Losses, Assignment and Quality Performance Standard
Methodology Specifications v14, section 3.2.4, Tables 3 and 4, the same cases as
packages/mssp-rules/src/risk.test.ts. Column meanings: PY2024 results data dictionary, pages 8-11.
"""

from datetime import date

import numpy as np
import polars as pl
import pytest

from aco import savings_sources as ss

FLAT = dict.fromkeys(ss.TYPES, 1.0)


def test_rule_by_agreement_start():
    assert ss.risk_rule(date(2019, 7, 1)) == "pathways"
    assert ss.risk_rule(date(2023, 1, 1)) == "pathways"
    assert ss.risk_rule(date(2024, 1, 1)) == "demographic"
    assert ss.risk_rule(date(2019, 1, 1)) is None


def test_pathways_caps_each_type_at_three_percent_table_3():
    by3 = {"esrd": 1.031, "dis": 1.123, "agdu": 0.987, "agnd": 1.025}
    py = {"esrd": 1.054, "dis": 1.074, "agdu": 1.046, "agnd": 1.001}
    cap = ss.risk_cap("pathways", by3, py, FLAT)
    assert cap["ratios"]["agdu"] == 1.03
    assert cap["ratios"]["dis"] == pytest.approx(1.074 / 1.123)
    assert cap["capped"]
    assert cap["ratio"] == pytest.approx(np.mean(list(cap["ratios"].values())))


def test_pathways_never_caps_a_fall():
    cap = ss.risk_cap("pathways", FLAT, dict.fromkeys(ss.TYPES, 0.8), FLAT)
    assert cap["ratio"] == pytest.approx(0.8)
    assert not cap["capped"]


TABLE_4 = {
    "by3": FLAT,
    "py": {"esrd": 0.98, "dis": 1.05, "agdu": 1.089, "agnd": 1.076},
    "demog_by3": FLAT,
    "demog_py": {"esrd": 1.035, "dis": 1.02, "agdu": 0.99, "agnd": 1.03},
    "weights": {"esrd": 0.05, "dis": 0.075, "agdu": 0.08, "agnd": 0.795},
}


def test_demographic_cap_table_4():
    t = TABLE_4
    cap = ss.risk_cap("demographic", t["by3"], t["py"], t["weights"], t["demog_by3"], t["demog_py"])
    assert cap["limit"] == pytest.approx(1.056, abs=5e-4)
    assert cap["capped"]
    assert cap["ratios"]["esrd"] == pytest.approx(0.98)
    assert cap["ratios"]["agdu"] == pytest.approx(cap["limit"])
    assert cap["ratios"]["agnd"] == pytest.approx(cap["limit"])


def test_demographic_cap_waits_for_the_aggregate():
    # Every type but one falls, so the aggregate stays under the cap and nothing is cut.
    t = TABLE_4
    py = {**dict.fromkeys(ss.TYPES, 0.95), "esrd": 1.2}
    cap = ss.risk_cap("demographic", t["by3"], py, t["weights"], t["demog_by3"], t["demog_py"])
    assert not cap["capped"]
    assert cap["ratios"]["esrd"] == pytest.approx(1.2)


def test_headroom_is_the_rise_left_before_every_type_is_capped():
    cap = ss.risk_cap("pathways", FLAT, dict.fromkeys(ss.TYPES, 1.01), FLAT)
    assert cap["headroom"] == pytest.approx(1.03 / 1.01 - 1)
    full = ss.risk_cap("pathways", FLAT, dict.fromkeys(ss.TYPES, 1.05), FLAT)
    assert full["headroom"] == 0


def _row(**over) -> dict:
    """An ACO-year in PY2024 with a 2022 agreement: H includes a $200 regional adjustment."""
    py = 10_000.0
    base = {
        "aco_id": "A0001",
        "performance_year": 2024,
        "current_start_date": date(2022, 1, 1),
        "mid_year_termination": False,
        "person_years": py,
        "benchmark_historical": 11_000.0,
        "benchmark_updated": 13_200.0,
        "benchmark_total": 13_200.0 * py,
        "expenditure_total": 12_500.0 * py,
        "benchmark_minus_expenditure": 700.0 * py,
        "regional_adjustment": 200.0,
        "prior_savings_adjustment": None,
        "adjustment_category": "regional",
        "service_area_states": ["FL"],
    }
    for t in ss.TYPES:
        base[f"person_years_{t}"] = py / 4
        base[f"hcc_{t}_by3"] = 1.0
        base[f"hcc_{t}_py"] = 1.02
        base[f"demog_{t}_by3"] = None
        base[f"demog_{t}_py"] = None
        base[f"risk_weight_{t}"] = 0.25
        base[f"spend_pc_{t}_by3"] = 10_000.0
        base[f"spend_pc_{t}_py"] = 12_000.0
    return {**base, **over}


def test_adjustment_follows_the_category():
    assert ss.adjustment(_row()) == 200.0
    assert (
        ss.adjustment(_row(adjustment_category="prior_savings", prior_savings_adjustment=150.0))
        == 150.0
    )
    assert ss.adjustment(_row(adjustment_category="none")) == 0.0
    assert ss.adjustment(_row(adjustment_category="population")) is None
    # 2022-23 files have no category: the regional adjustment applies, positive or negative.
    assert ss.adjustment(_row(adjustment_category=None, regional_adjustment=-22.0)) == -22.0


def test_pieces_sum_to_savings_and_match_by_hand():
    p = ss.pieces(_row())
    f = 13_200 / 11_000
    r = 1.02
    assert p["adjustment"] == pytest.approx(200 * f)
    assert p["risk"] == pytest.approx(10_800 * f * (1 - 1 / r))
    assert p["own"] == pytest.approx(10_800 * f / r - 12_500)
    assert p["adjustment"] + p["risk"] + p["own"] == pytest.approx(700)
    assert p["share_adjustment"] + p["share_risk"] + p["share_own"] == pytest.approx(700 / 13_200)
    assert p["trend"] == pytest.approx(f / r)


def test_risk_capped_at_three_percent_in_the_pieces():
    p = ss.pieces(_row(**{f"hcc_{t}_py": 1.10 for t in ss.TYPES}))
    assert p["ratio"] == pytest.approx(1.03)
    assert p["capped"]


def test_missing_risk_leaves_adjustment_and_the_rest():
    p = ss.pieces(_row(hcc_esrd_py=None))
    assert not p["risk_known"]
    assert p["adjustment"] == pytest.approx(200 * 13_200 / 11_000)
    assert p["rest"] == pytest.approx(700 - p["adjustment"])


def test_composite_risk_and_growth():
    p = ss.pieces(_row(hcc_esrd_py=1.10))
    assert p["hcc_py"] == pytest.approx((1.10 + 1.02 * 3) / 4)
    assert p["hcc_growth"] == pytest.approx(p["hcc_py"] - 1)


def _frame(rows: list[dict]) -> pl.DataFrame:
    return pl.DataFrame(rows, infer_schema_length=None)


def test_group_check_keeps_the_split_when_risk_explains_the_update():
    rng = np.random.default_rng(0)
    rows = []
    for i in range(30):
        g = 1.0 + rng.normal(0, 0.02)
        rows.append(
            _row(
                aco_id=f"A{i:04d}",
                **{f"hcc_{t}_py": g for t in ss.TYPES},
                benchmark_updated=11_000 * 1.15 * min(g, 1.03),
                benchmark_total=11_000 * 1.15 * min(g, 1.03) * 10_000,
                expenditure_total=12_000.0 * 10_000,
                benchmark_minus_expenditure=(11_000 * 1.15 * min(g, 1.03) - 12_000) * 10_000,
            )
        )
    t = ss.table(_frame(rows))
    assert t["split"].all()
    assert t["group_checked"].all()


def test_group_check_drops_the_split_when_risk_does_not_explain_it():
    rng = np.random.default_rng(1)
    rows = []
    for i in range(30):
        g = 1.0 + rng.normal(0, 0.02)
        upd = 11_000 * 1.15  # The update ignores risk, so dividing by r only adds noise.
        rows.append(
            _row(
                aco_id=f"A{i:04d}",
                **{f"hcc_{t}_py": g for t in ss.TYPES},
                benchmark_updated=upd,
                benchmark_total=upd * 10_000,
                expenditure_total=12_000.0 * 10_000,
                benchmark_minus_expenditure=(upd - 12_000) * 10_000,
            )
        )
    t = ss.table(_frame(rows))
    assert not t["split"].any()
    assert t["rest"].is_not_null().all()


def test_small_groups_cannot_be_checked():
    t = ss.table(_frame([_row(aco_id=f"A{i:04d}") for i in range(5)]))
    assert not t["split"].any()


def test_expected_cost_uses_program_cost_per_unit_of_risk():
    rows = [_row(aco_id="A0001"), _row(aco_id="A0002", **{f"hcc_{t}_py": 1.20 for t in ss.TYPES})]
    t = ss.table(_frame(rows)).sort("aco_id")
    # Same spending by type, so the program's cost per unit of risk is 12,000 / mean score.
    c = 12_000 / ((1.02 + 1.20) / 2)
    assert t["expected_cost"][0] == pytest.approx(c * 1.02)
    assert t["expected_cost"][1] == pytest.approx(c * 1.20)
    assert t["target_per_expected"][0] == pytest.approx(13_200 / (c * 1.02))


def test_variance_shares_sum_to_one_and_name_a_clear_main_source():
    rng = np.random.default_rng(2)
    n = 400
    own = rng.normal(0.03, 0.04, n)
    d = pl.DataFrame(
        {
            "share_adjustment": rng.normal(0.02, 0.005, n),
            "share_risk": rng.normal(0.01, 0.005, n),
            "share_own": own,
        }
    )
    out = ss.variance_shares(d, ["share_adjustment", "share_risk", "share_own"], "rate")
    # Rounded to four significant digits each.
    assert sum(v["share"] for v in out["shares"].values()) == pytest.approx(1, abs=1e-3)
    assert out["main"] == "share_own"


def test_no_main_source_when_pieces_overlap():
    rng = np.random.default_rng(3)
    n = 60
    d = pl.DataFrame({"a": rng.normal(0, 0.02, n), "b": rng.normal(0, 0.02, n)})
    out = ss.variance_shares(d, ["a", "b"], "rate")
    assert out["main"] is None


def test_within_state_drops_multi_state_and_lonely_acos():
    rows = (
        [{"service_area_states": ["FL"], "x": float(i)} for i in range(4)]
        + [{"service_area_states": ["GA"], "x": 10.0}]
        + [{"service_area_states": ["FL", "GA"], "x": 99.0}]
    )
    w = ss.within_state(pl.DataFrame(rows), ["x"])
    assert w.height == 4
    assert w["x"].sum() == pytest.approx(0)


def test_spearman_gives_ties_their_average_rank():
    """Spearman's rho with tied values ranked at their mean, worked by hand.

    Admissions per 1,000 repeat across ACOs. Ranking ties by sort order made rho depend on the
    machine: numpy orders ties differently on ARM and x86, so CI and a laptop disagreed.
    Ranks of a are 0, 1.5, 1.5, 3 and of b 0, 2, 1, 3; rho = 4.5 / sqrt(4.5 × 5) = sqrt(0.9).
    """
    a = np.array([1.0, 2.0, 2.0, 3.0])
    b = np.array([1.0, 3.0, 2.0, 4.0])
    assert ss._spearman(a, b) == pytest.approx(np.sqrt(0.9))
    # Swapping the two tied rows can't change it.
    p = np.array([0, 2, 1, 3])
    assert ss._spearman(a[p], b[p]) == pytest.approx(ss._spearman(a, b))
