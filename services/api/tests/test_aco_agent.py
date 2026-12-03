"""The agent loop against a scripted model. No test calls Anthropic."""

import asyncio
import json

import pytest

from app.aco import agent, tools
from app.aco.answer import cited
from app.ai.providers import ProviderError
from tests.fake_model import FakeModel, answers, asks, message

RATE = ("lookup", {"aco_id": "A1001", "field": "savings_rate", "period": "2025"})
CITED = (0.0485, "results_2025.csv", 2025, "Sav_rate")
QUESTION = "What was the savings rate for A1001 in PY2025?"


def run(model: FakeModel, question: str = QUESTION) -> agent.Outcome:
    return asyncio.run(agent.run(question, model))


def failure(*replies: dict) -> ProviderError:
    with pytest.raises(ProviderError) as e:
        run(FakeModel(*replies))
    return e.value


def test_tool_then_answer():
    model = FakeModel(asks(RATE), answers("A1001's savings rate was 4.85% in PY2025.", (CITED,)))
    out = run(model)

    assert out.answer.text == "A1001's savings rate was 4.85% in PY2025."
    assert out.answer.numbers[0].column == "Sav_rate"
    assert out.tool_calls == [
        {"name": RATE[0], "arguments": RATE[1], "result": tools.call(*RATE)},
    ]
    assert out.models == ["claude-opus-5-5"]
    assert out.usage.calls == 2
    assert out.usage.output_tokens == 10
    # Cached input is still input.
    assert out.usage.input_tokens == 30


def test_the_conversation_is_replayed_exactly():
    """Preserved thinking and caching both need earlier turns sent back unchanged."""
    model = FakeModel(asks(RATE), answers("4.85% for A1001.", (CITED,)))
    run(model)
    first, second = model.requests

    for same in ("system", "tools", "output_config", "cache_control"):
        assert first[same] == second[same]
    assert second["messages"][: len(first["messages"])] == first["messages"]
    echoed, results = second["messages"][1:]
    assert echoed["role"] == "assistant"
    assert [b.type for b in echoed["content"]] == ["thinking", "tool_use"]
    assert results["role"] == "user"
    assert json.loads(results["content"][0]["content"]) == tools.call(*RATE)
    assert results["content"][0]["is_error"] is False


def test_no_parameter_the_model_rejects():
    model = FakeModel(asks(RATE), answers("4.85% for A1001.", (CITED,)))
    run(model)
    for request in model.requests:
        assert not {"thinking", "temperature", "top_p", "top_k", "tool_choice"} & set(request)
        assert request["messages"][-1]["role"] == "user", "no prefill"
        assert request["output_config"]["effort"] == agent.EFFORT


def test_parallel_results_go_back_in_one_message():
    other = ("lookup", {"aco_id": "A4641", "field": "savings_rate", "period": "2025"})
    model = FakeModel(asks(RATE, other), answers("4.85% for A1001.", (CITED,)))
    out = run(model)
    results = model.requests[1]["messages"][-1]["content"]
    assert [r["tool_use_id"] for r in results] == ["toolu_0_lookup", "toolu_1_lookup"]
    assert len(out.tool_calls) == 2


def test_a_tool_error_goes_back_as_an_error_the_model_can_read():
    bad = ("lookup", {"aco_id": "A9999", "field": "savings_rate", "period": "2025"})
    model = FakeModel(asks(bad), answers("No ACO A9999 is in the files."))
    out = run(model, "What was the savings rate for A9999 in PY2025?")
    sent = model.requests[1]["messages"][-1]["content"][0]
    assert sent["is_error"] is True
    assert "unknown_aco" in sent["content"]
    assert out.tool_calls[0]["result"]["error"]["code"] == "unknown_aco"
    assert out.answer.numbers == []


def test_caveats_come_from_the_tools_not_the_model():
    spend = ("lookup", {"aco_id": "A1001", "field": "spend_inpatient", "period": "2023"})
    value = tools.call(*spend)["value"]
    model = FakeModel(
        asks(spend, spend),
        answers(
            f"Inpatient spend was ${value:,}.",
            ((value, "results_2023.csv", 2023, "CapAnn_INP_All"),),
        ),
    )
    out = run(model, "What was inpatient spend for A1001 in PY2023?")
    assert out.answer.caveats == ["covid_2023"], "once, though two calls returned it"


def test_a_refusal_needs_no_tools_and_carries_no_caveats():
    model = FakeModel(answers("I can't predict PY2027 results.", refused="forecast"))
    out = run(model, "What will A1001's savings rate be in PY2027?")
    assert out.answer.refused == "forecast"
    assert out.tool_calls == out.answer.caveats == out.answer.numbers == []


# --- answers that code checks before anyone sees them ---


def corrected(*bad: dict) -> tuple[FakeModel, agent.Outcome]:
    model = FakeModel(*bad, answers("A1001's savings rate was 4.85% in PY2025.", (CITED,)))
    return model, run(model)


@pytest.mark.parametrize(
    ("bad", "told"),
    [
        (answers("It was 4.85%, 37% better than peers.", (CITED,)), "37%"),
        (answers("It was 4.85%.", ((0.0485, "results_2024.csv", 2024, "Sav_rate"),)), "0.0485"),
        (answers("It was 4.85%.", ((0.05, "results_2025.csv", 2025, "Sav_rate"),)), "0.05"),
        (answers("It was -4.85%.", ((-0.0485, "results_2025.csv", 2025, "Sav_rate"),)), "-0.0485"),
        (answers("It was 4.85%."), "numbers"),
        (answers("I can't say.", (CITED,), refused="forecast"), "refus"),
        (answers(" "), "text"),
    ],
)
def test_a_bad_answer_is_sent_back_once(bad, told):
    model, out = corrected(asks(RATE), bad)
    assert out.answer.numbers[0].value == 0.0485
    sent = model.requests[2]["messages"][-1]
    assert sent["role"] == "user"
    assert told in sent["content"]


def test_an_answer_without_a_tool_is_sent_back():
    model, out = corrected(answers("Gross savings is benchmark less spend."), asks(RATE))
    assert "tool" in model.requests[1]["messages"][-1]["content"]
    assert len(out.tool_calls) == 1


def test_a_second_bad_answer_is_withheld():
    bad = answers("It was 4.85%, 37% better than peers.", (CITED,))
    error = failure(asks(RATE), bad, bad)
    assert error.status_code == 422
    assert "37%" not in error.detail, "the unsupported figure isn't shown"


def test_a_published_null_can_be_answered_with_no_numbers():
    gone = ("lookup", {"aco_id": "A1854", "field": "snf_discharges", "period": "2014"})
    out = run(
        FakeModel(asks(gone), answers("CMS suppressed it, so there is no value for A1854.")),
        "What was the SNF stay rate for A1854 in PY2014?",
    )
    assert out.answer.numbers == []


def test_a_difference_is_cited_from_either_value():
    args = {"aco_id": "A1001", "field": "admissions", "periods": ["2024", "2025"]}
    for file, year in (("results_2025.csv", 2025), ("results_2024.csv", 2024)):
        model = FakeModel(
            asks(("trend", args)), answers("Up by 4 for A1001.", ((4.0, file, year, "ADM"),))
        )
        assert run(model, "How did admissions change?").answer.numbers[0].value == 4


def test_a_what_if_cites_calculated_figures():
    args = {"aco_id": "A1001", "period": "2025", "admissions": -0.1}
    r = tools.call("scenario", args)
    numbers = tuple(
        (r[k], "results_2025.csv", 2025, "calculated") for k in ("net", "change", "low", "high")
    )
    out = run(
        FakeModel(asks(("scenario", args)), answers(f"About ${r['net']:,.0f}.", numbers)),
        "Suppose admissions were 10% lower?",
    )
    assert {"not_forecast", "benchmark_fixed"} <= set(out.answer.caveats)
    found = cited(out.answer, out.tool_calls)
    assert [e.label for e in found][:2] == [
        "Net savings in this what-if",
        "Change in net savings",
    ]
    assert all(e.unit == "dollars" and e.aco_id == "A1001" for e in found)


def test_evidence_says_what_each_number_is():
    out = run(FakeModel(asks(RATE), answers("4.85% for A1001.", (CITED,))))
    (e,) = cited(out.answer, out.tool_calls)
    assert (e.label, e.unit, e.aco_id, e.period) == ("Savings rate", "fraction", "A1001", "2025")
    assert (e.file, e.performance_year, e.column) == CITED[1:]
    assert e.aco_name


# --- ways it stops ---


def test_it_stops_after_a_fixed_number_of_model_calls():
    model = FakeModel(*[asks(RATE)] * 50)
    with pytest.raises(ProviderError) as e:
        run(model)
    assert e.value.status_code == 422
    assert len(model.requests) == agent.MAX_CALLS


def test_it_stops_before_running_too_many_tools():
    model = FakeModel(asks(*[RATE] * (agent.MAX_TOOLS + 1)))
    with pytest.raises(ProviderError) as e:
        run(model)
    assert e.value.status_code == 422


@pytest.mark.parametrize(
    ("stop", "status"),
    [("refusal", 422), ("max_tokens", 502), ("pause_turn", 502)],
)
def test_other_stops_are_errors_read_before_content(stop, status):
    assert failure(message([], stop)).status_code == status


def test_tools_in_a_cut_off_turn_are_not_run():
    cut = asks(RATE) | {"stop_reason": "max_tokens"}
    assert failure(cut).status_code == 502


def test_an_unreadable_answer_is_an_error():
    assert failure(message([{"type": "text", "text": "{"}], "end_turn")).status_code == 502


def test_it_gives_up_on_time(monkeypatch):
    monkeypatch.setattr(agent, "DEADLINE_SECONDS", 0.01)

    async def slow(**_):
        await asyncio.sleep(1)

    with pytest.raises(ProviderError) as e:
        asyncio.run(agent.run(QUESTION, slow))
    assert e.value.status_code == 504


def test_every_model_that_served_a_turn_is_named():
    model = FakeModel(asks(RATE, model="claude-opus-4-8"), answers("4.85% for A1001.", (CITED,)))
    assert run(model).models == ["claude-opus-4-8", "claude-opus-5-5"]


# --- what the model is given ---


def test_the_answer_schema_uses_only_what_structured_outputs_allow():
    banned = {"minimum", "maximum", "minLength", "maxLength", "pattern", "minItems", "maxItems"}

    def check(node):
        if isinstance(node, dict):
            assert not banned & set(node), node
            if node.get("type") == "object":
                assert node["additionalProperties"] is False
                assert set(node["required"]) == set(node["properties"])
            for v in node.values():
                check(v)
        elif isinstance(node, list):
            for v in node:
                check(v)

    check(agent.ANSWER_SCHEMA)


def test_the_prompt_names_every_kind_of_refusal():
    for kind in ("forecast", "causal", "upcoding", "individual", "out_of_scope"):
        assert f"- {kind}:" in agent.SYSTEM


def test_the_prompt_does_not_hold_answers():
    """No ACO or figure from the answer key in the prompt, or the scores would mean nothing."""
    from app.aco import grade

    for q in grade.questions():
        assert q["question"] not in agent.SYSTEM
        for call in q["tools"]:
            aco = call["arguments"].get("aco_id")
            assert aco is None or aco not in agent.SYSTEM


def test_contract_changes_with_the_prompt(monkeypatch):
    before = agent.contract()
    monkeypatch.setattr(agent, "SYSTEM", agent.SYSTEM + " ")
    assert agent.contract() != before
