"""Read-only query tools. Expected values are from the committed CMS files in data/aco."""

import json

import httpx2
import pytest

from app.aco import engine, tools
from app.aco.dataset import DATA_DIR
from app.aco.engine import fetch as real_fetch
from app.config import get_settings


def raw(period: str, aco_id: str, field: str):
    data = json.loads((DATA_DIR / f"{period}.json").read_text())
    return data[field][data["aco_id"].index(aco_id)]


def test_lookup_returns_the_value_and_where_it_came_from():
    r = tools.lookup(aco_id="A1001", field="savings_rate", period="2025")
    assert r.value == raw("2025", "A1001", "savings_rate") == 0.0485
    assert r.unit == "fraction"
    assert (r.source.file, r.source.performance_year, r.source.column) == (
        "results_2025.csv",
        2025,
        "Sav_rate",
    )


def test_a_missing_value_says_why_and_is_never_zero():
    r = tools.lookup(aco_id="A1854", field="snf_discharges", period="2014")
    assert r.value is None
    assert r.missing == "suppressed"


@pytest.mark.parametrize(
    ("args", "code"),
    [
        ({"aco_id": "A0000", "field": "savings_rate", "period": "2025"}, "unknown_aco"),
        ({"aco_id": "A1001", "field": "shoe_size", "period": "2025"}, "unknown_field"),
        ({"aco_id": "A1001", "field": "savings_rate", "period": "2031"}, "unknown_period"),
        # CMS published no SNF length of stay in the PY2020 file.
        ({"aco_id": "A1001", "field": "snf_length_of_stay", "period": "2020"}, "not_published"),
    ],
)
def test_bad_requests_are_named_not_guessed(args, code):
    with pytest.raises(tools.ToolError) as e:
        tools.lookup(**args)
    assert e.value.code == code


def test_find_matches_names_and_reports_every_candidate():
    r = tools.find_aco(text="baroma")
    assert r.total >= 1
    assert all("baroma" in " ".join(c.names).lower() for c in r.candidates)
    assert tools.find_aco(text="zzzz nobody").total == 0
    assert len(tools.find_aco(text="care", limit=5).candidates) == 5


def test_rank_counts_ties_and_says_how_many_had_no_value():
    r = tools.rank(field="admissions", period="2025", order="lowest", n=3)
    data = json.loads((DATA_DIR / "2025.json").read_text())
    both = zip(data["admissions"], data["mid_year_termination"], strict=True)
    have = sorted(v for v, part in both if v is not None and not part)
    assert [row.value for row in r.rows] == have[:3]
    assert r.ranked == len(have)
    assert r.ranked + r.without_value + r.left_mid_year == len(data["aco_id"])


def test_rank_filters_and_places_one_aco():
    r = tools.rank(field="savings_rate", period="2025", order="highest", n=1, track="ENHANCED",
                   aco_id="A1001")  # fmt: skip
    assert {row.track for row in r.rows} == {"ENHANCED"}
    assert 1 <= r.position <= r.ranked


def test_summary_adds_up():
    r = tools.summarize(field="earned_savings_loss", period="2025")
    # 379 earned and 13 owed in PY2025 (pipelines/tests/test_aco_outputs.py).
    assert (r.positive, r.negative) == (379, 13)
    assert r.n == 472


def test_compare_and_trend_carry_the_caveats_they_need():
    same = tools.compare(aco_ids=["A1001", "A1063"], field="admissions", period="2025")
    assert [v.aco_id for v in same.values] == ["A1001", "A1063"]
    across = tools.trend(aco_id="A1001", field="quality_score", periods=["2023", "2024"])
    assert "quality_regime" in {c.id for c in across.caveats}
    within = tools.trend(aco_id="A1001", field="quality_score", periods=["2024", "2025"])
    assert "quality_regime" not in {c.id for c in within.caveats}
    nineteen = tools.trend(aco_id="A1001", field="savings_rate", periods=["2018", "2019", "2020"])
    assert "py2019_two_files" in {c.id for c in nineteen.caveats}
    covid = tools.lookup(aco_id="A1001", field="spend_inpatient", period="2023")
    assert "covid_2023" in {c.id for c in covid.caveats}


def test_a_long_gap_in_the_record_is_a_gap_not_an_error():
    r = tools.trend(aco_id="A1001", field="savings_rate", periods=["2013", "2025"])
    first = r.values[0]
    assert first.value is None
    assert first.missing in {"not_in_file", "not_published"}


def test_tools_never_write_and_cover_only_public_aggregate_fields():
    schemas = tools.tool_schemas()
    assert {s["name"] for s in schemas} == set(tools.TOOLS)
    for s in schemas:
        assert s["input_schema"]["additionalProperties"] is False
        json.dumps(s)
    fields = set(tools.FIELDS)
    assert not any(w in f for f in fields for w in ("email", "phone", "contact", "bene_id", "mbi"))


def test_call_turns_bad_arguments_into_a_result_the_model_can_read():
    assert tools.call("lookup", {"aco_id": "A1001"})["error"]["code"] == "bad_arguments"
    assert tools.call("drop_table", {})["error"]["code"] == "unknown_tool"
    ok = tools.call("lookup", {"aco_id": "A1001", "field": "savings_rate", "period": "2025"})
    assert ok["value"] == 0.0485


def test_differences_come_from_the_tool_and_never_cross_a_scoring_change():
    t = tools.trend(aco_id="A1001", field="admissions", periods=["2024", "2025"])
    assert t.difference == raw("2025", "A1001", "admissions") - raw("2024", "A1001", "admissions")
    assert (
        tools.trend(aco_id="A1001", field="quality_score", periods=["2023", "2024"]).difference
        is None
    )
    c = tools.compare(aco_ids=["A1001", "A1063"], field="admissions", period="2025")
    a, b = (raw("2025", x, "admissions") for x in ("A1001", "A1063"))
    assert c.difference == abs(a - b)
    yes = tools.compare(aco_ids=["A1001", "A1063"], field="met_quality_standard", period="2025")
    assert yes.difference is None


# --- scenario: the engine's answer, passed through with sources and caveats ---

LESS = {"aco_id": "A1001", "period": "2025", "admissions": -0.1}


def test_a_scenario_passes_the_engine_through_and_names_what_it_used():
    r = tools.call("scenario", LESS)
    assert (r["net"], r["change"]) == (99089580.66, 26653614.44)
    assert r["low"] < r["net"] < r["high"]
    assert r["source"]["column"] == "calculated"
    used = {i["field"]: (i["value"], i["source"]["column"]) for i in r["inputs"]}
    assert used["spend_inpatient"] == (raw("2025", "A1001", "spend_inpatient"), "CapAnn_INP_All")
    assert used["benchmark_total"][1] == "ABtotBnchmk"
    assert "spend_snf" not in used
    assert {c["id"] for c in r["caveats"]} == {"not_forecast", "benchmark_fixed", "returning_care"}


def test_one_scenario_always_makes_one_url():
    assert engine.query(year="2025", aco="A1001", admissions=-0.1) == (
        "aco=A1001&admissions=-0.1&year=2025"
    )
    # Python would write these as 2000000.0, 1e-05 and 95.0.
    assert engine.query(program_cost=2e6, risk_score=1e-5, quality_score=95.0) == (
        "program_cost=2000000&quality_score=95&risk_score=0.00001"
    )


@pytest.mark.parametrize(
    "bad",
    [
        {"aco_id": "A1001", "period": "2025"},
        {**LESS, "period": "2021"},
        {**LESS, "admissions": -2},
        {**LESS, "quality_score": 101},
        {**LESS, "program_cost": -1},
        {**LESS, "aco_id": "A1001&year=2024"},
        {**LESS, "shoe_size": 9},
    ],
)
def test_bad_levers_never_reach_the_engine(bad, monkeypatch):
    monkeypatch.setattr(engine, "fetch", lambda q: pytest.fail(q))
    assert tools.call("scenario", bad)["error"]["code"] == "bad_arguments"


def reply():
    return engine.fetch("aco=A1001&admissions=-0.1&year=2025")[1]


def test_an_engine_on_other_data_is_refused_not_mixed(monkeypatch):
    other, someone_else = reply(), (200, reply() | {"aco_id": "A1063"})
    other = other | {"inputs": other["inputs"] | {"expenditure_total": 1}}
    monkeypatch.setattr(engine, "fetch", lambda _: (200, other))
    assert tools.call("scenario", LESS)["error"]["code"] == "data_mismatch"
    monkeypatch.setattr(engine, "fetch", lambda _: someone_else)
    assert tools.call("scenario", LESS)["error"]["code"] == "data_mismatch"


def test_the_engine_says_why_it_refused(monkeypatch):
    error = {"error": {"code": "left_mid_year", "message": "no full-year rates"}}
    monkeypatch.setattr(engine, "fetch", lambda _: (422, error))
    assert tools.call("scenario", LESS) == error


def test_an_engine_that_is_down_or_broken_says_so(monkeypatch):
    def down(_):
        raise httpx2.ConnectTimeout("10.0.0.1 timed out")

    monkeypatch.setattr(engine, "fetch", down)
    error = tools.call("scenario", LESS)["error"]
    assert error["code"] == "engine_unavailable"
    assert "10.0.0.1" not in error["message"]
    for broken in ((502, "<html>"), (200, {"net": 1}), (500, {"error": "boom"}), (200, None)):
        monkeypatch.setattr(engine, "fetch", lambda _, b=broken: b)
        assert tools.call("scenario", LESS)["error"]["code"] == "engine_unavailable"


def test_the_engine_is_only_called_where_the_settings_say(monkeypatch):
    seen = {}

    def get(url, **options):
        seen.update(options, url=url)
        return httpx2.Response(200, json={})

    monkeypatch.setattr(engine.httpx2, "get", get)
    assert real_fetch("aco=A1001") == (200, {})
    assert seen["url"] == f"{get_settings().aco_app_url}/api/scenario?aco=A1001"
    assert seen["follow_redirects"] is False
    assert 0 < seen["timeout"] <= 10
