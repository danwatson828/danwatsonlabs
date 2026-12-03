"""The agent's answer key is current and covers what the PRD lists."""

import json
from collections import Counter

from aco import eval_gold

KEY = json.loads(eval_gold.PATH.read_text())


def test_the_committed_key_matches_the_committed_dataset():
    assert json.loads(json.dumps(eval_gold.build())) == KEY


def test_it_covers_every_kind_of_question():
    kinds = Counter(q["type"] for q in KEY)
    assert set(kinds) == {
        "lookup", "compare", "trend", "rank", "summary", "define", "refuse", "scenario"
    }  # fmt: skip
    assert len({q["id"] for q in KEY}) == len({q["question"] for q in KEY}) == len(KEY)
    assert {q["refuse"] for q in KEY} - {None} == {
        "forecast", "causal", "upcoding", "individual", "out_of_scope"
    }  # fmt: skip
    # Every documented trap the tools know is asked about at least once.
    assert {c for q in KEY for c in q["caveats"]} == {
        "quality_regime", "py2013_months", "py2019_two_files", "covid_2023", "left_mid_year",
        "benchmark_rules", "pc_flex_2025", "not_forecast", "benchmark_fixed", "returning_care",
        "revenue_limit", "guardrail", "quality_threshold", "risk_next_year",
    }  # fmt: skip


def test_a_question_with_no_answer_says_so():
    none = [q for q in KEY if q.get("no_value")]
    assert len(none) == 2
    assert all(q["numbers"] == [] for q in none)


def test_scenario_questions_reach_every_rule_they_name():
    """Threshold crossed and missed, cap reached, one-sided loss, guardrail, quality lost."""
    values = {q["id"]: [n["value"] for n in q["numbers"]] for q in KEY if q["type"] == "scenario"}
    assert len(values) == 18
    net, change = values["scenario-06"]
    assert net == change > 0  # A1522 was below its minimum savings rate and paid nothing.
    assert values["scenario-07"] == [0, 0]
    assert values["scenario-09"] == [0, 0]
    assert values["scenario-12"] == [0, 0]
    assert values["scenario-14"][0] == 0 > values["scenario-14"][1]
    assert values["scenario-15"][1] == 0
    assert values["scenario-17"][1] == -2_000_000


def test_the_sketch_of_the_rules_matches_what_cms_paid():
    """Savers with no half-rate sharing, and PY2024-25 losses, at packages/mssp-rules' tolerance."""
    d = eval_gold.pl.read_parquet(eval_gold.OUT / "aco_year.parquet").to_dicts()
    checked, missed = {True: 0, False: 0}, []
    for r in d:
        saver = r["period"] >= "2022" and r["earned_savings_loss"] > 0 and not r["reduced_sharing"]
        owes = r["period"] >= "2024" and r["earned_savings_loss"] < 0
        if not (saver or owes):
            continue
        standard = "met" if r["met_quality_standard"] else "alternative"
        got = eval_gold.paid(
            r, r["expenditure_total"], r["benchmark_total"], standard, r["quality_score"]
        )
        checked[saver] += 1
        if abs(got - r["earned_savings_loss"]) > max(100, 0.005 * abs(r["earned_savings_loss"])):
            missed.append(f"{r['aco_id']} {r['period']}")
    assert checked[True] > 1_300 and checked[False] == 29
    # The engine's documented exceptions (apps/aco/lib/lib.test.ts), not new ones.
    assert set(missed) <= {"A1070 2022", "A1080 2022", "A4924 2025"}
