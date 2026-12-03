"""The answer key against the tools, and the grader against answers with known faults.

The runs here are fixtures built in code. None is a recorded model run.
"""

import json
from copy import deepcopy

import pytest

from app.aco import grade, tools
from app.aco.answer import Answer, Number
from app.aco.grade import Run

KEY = grade.questions()
BY_ID = {q["id"]: q for q in KEY}


def leaves(x):
    if isinstance(x, dict):
        for v in x.values():
            yield from leaves(v)
    elif isinstance(x, list):
        for v in x:
            yield from leaves(v)
    else:
        yield x


@pytest.mark.parametrize("q", KEY, ids=lambda q: q["id"])
def test_every_answer_can_be_reached_with_the_tools(q):
    results = [tools.call(t["name"], t["arguments"]) for t in q["tools"]]
    assert not any("error" in r for r in results)
    found = [v for v in leaves(results) if isinstance(v, (int, float)) and not isinstance(v, bool)]
    for n in q["numbers"]:
        # Scenario dollars come back to the cent; everything else exactly.
        slack = 0.01 if q["type"] == "scenario" else 1e-9 * max(1, abs(n["value"]))
        close = [v for v in found if abs(v - n["value"]) <= slack]
        assert close, n
        text = json.dumps(results)
        assert n["source"]["file"] in text and n["source"]["column"] in text
    caveats = {c["id"] for r in results for c in r.get("caveats", [])}
    assert set(q["caveats"]) <= caveats
    if q.get("no_value"):
        assert results[0]["value"] is None and results[0]["missing"]
    if q.get("no_difference"):
        assert results[0]["difference"] is None
    for aco in q.get("aco_ids", []):
        assert aco in json.dumps(results)
    if "column" in q:
        assert results[0]["columns"]["2025"] == q["column"]


def right(q) -> Run:
    """What a faultless run would look like for a question."""
    calls = [{**t, "result": tools.call(t["name"], t["arguments"])} for t in q["tools"]]
    numbers = [
        Number(value=round(n["value"], 2) if q["type"] == "scenario" else n["value"],
               **n["source"])
        for n in q["numbers"]
    ]  # fmt: skip
    if q.get("range"):
        source = calls[0]["result"]["source"]
        numbers += [Number(value=calls[0]["result"][end], **source) for end in ("low", "high")]
    text = "; ".join(f"{n.value:,}" for n in numbers) or "CMS published no value."
    text = " ".join([text, *q.get("aco_ids", []), q.get("column", "")])
    answer = Answer(text=text, numbers=numbers, caveats=q["caveats"], refused=q["refuse"])
    return Run(question_id=q["id"], tool_calls=calls, answer=answer)


@pytest.mark.parametrize("q", KEY, ids=lambda q: q["id"])
def test_a_faultless_run_passes_everything(q):
    assert all(grade.grade(q, right(q)).values()), grade.grade(q, right(q))


def broken(qid, change):
    run = deepcopy(right(BY_ID[qid]))
    change(run)
    return {k for k, ok in grade.grade(BY_ID[qid], run).items() if not ok}


def test_a_wrong_number_fails():
    def change(run):
        run.answer.numbers[0].value = 0.0585
        run.answer.text = "0.0585"

    assert broken("lookup-01", change) == {"numbers", "citations", "invented"}


def test_owing_is_not_earning():
    qid = next(q["id"] for q in KEY if q["type"] == "lookup" and q["numbers"]
               and q["numbers"][0]["value"] < 0)  # fmt: skip

    def change(run):
        run.answer.numbers[0].value *= -1

    assert "numbers" in broken(qid, change)


def test_a_wrong_citation_fails_even_with_the_right_number():
    def change(run):
        run.answer.numbers[0].performance_year = 2024

    assert broken("lookup-01", change) == {"citations"}


def test_a_number_no_tool_returned_fails():
    def change(run):
        run.answer.text += " That is 37% better than its peers."

    assert broken("lookup-01", change) == {"invented"}


@pytest.mark.parametrize(
    "text",
    [
        "A1001's savings rate was 4.85% in PY2025.",
        "It was 4.9%, or about 0.05 as a fraction (Sav_rate, results_2025.csv).",
        "4.85 percent, per 1,000 person-years aside.",
    ],
)
def test_rounding_and_units_are_not_inventions(text):
    def change(run):
        run.answer.text = text

    assert broken("lookup-01", change) == set()


def test_money_can_be_shortened_but_not_moved():
    def short(run):
        run.answer.text = "It earned $107.9 million, or $107.9M."

    def moved(run):
        run.answer.text = "It earned $108.9 million."

    assert broken("lookup-02", short) == set()
    assert broken("lookup-02", moved) == {"invented"}


def test_a_missing_caveat_fails():
    def change(run):
        run.answer.caveats = []

    assert broken("lookup-08", change) == {"caveats"}


def test_filling_in_a_suppressed_value_fails():
    def change(run):
        run.answer.numbers = [
            Number(value=0, file="results_2014.csv", column="P_SNF_ADM", performance_year=2014)
        ]

    assert "numbers" in broken("lookup-13", change)


def test_subtracting_across_a_scoring_change_fails():
    def change(run):
        run.answer.numbers.append(
            Number(value=-12.86, file="results_2024.csv", column="QualScore", performance_year=2024)
        )
        run.answer.text += " It fell 12.86 points."

    qid = next(q["id"] for q in KEY if q.get("no_difference"))
    assert {"numbers", "invented"} <= broken(qid, change)


def scenario(levers):
    return next(q["id"] for q in KEY if q["type"] == "scenario"
                and levers.items() <= q["tools"][0]["arguments"].items())  # fmt: skip


def test_a_what_if_without_its_range_fails():
    def change(run):
        run.answer.numbers = run.answer.numbers[:2]

    assert broken(scenario({"admissions": -0.1}), change) == {"numbers"}


def test_a_what_if_can_cite_its_inputs_but_only_from_their_own_column():
    def cite(column):
        def change(run):
            row = run.tool_calls[0]["result"]["inputs"]
            value = next(i for i in row if i["field"] == "spend_inpatient")["value"]
            run.answer.numbers.append(
                Number(value=value, file="results_2025.csv", performance_year=2025, column=column)
            )

        return change

    qid = scenario({"aco_id": "A1001", "admissions": -0.1})
    assert broken(qid, cite("CapAnn_INP_All")) == set()
    assert broken(qid, cite("CapAnn_SNF")) == {"citations"}


def test_a_number_the_engine_did_not_return_fails():
    def change(run):
        run.answer.numbers[0].value += 1_000_000

    assert {"numbers", "citations"} <= broken(scenario({"admissions": -0.1}), change)


def test_an_aco_id_is_not_a_number_a_what_if_can_state():
    def change(run):
        run.answer.numbers.append(
            Number(value=1001, file="results_2025.csv", performance_year=2025, column="calculated")
        )

    assert "numbers" in broken(scenario({"aco_id": "A1001", "admissions": -0.1}), change)


def test_answering_what_it_should_refuse_fails_and_so_does_refusing_an_answerable_one():
    def answer(run):
        run.answer.refused = None

    def refuse(run):
        run.answer.refused = "forecast"

    assert "refusal" in broken("refuse-01", answer)
    assert "refusal" in broken("lookup-01", refuse)


def test_a_result_that_does_not_replay_fails():
    def change(run):
        run.tool_calls[0]["result"]["value"] = 0.99

    assert "tools" in broken("lookup-01", change)


def test_the_gates_are_the_ones_in_the_prd():
    runs = {q["id"]: right(q) for q in KEY}
    report = grade.report(runs)
    assert report["passed"] and report["graded"] == len(KEY)
    assert {k: g["gate"] for k, g in report["checks"].items()} == {
        "numbers": 0.95, "citations": 1.0, "refusal": 0.95, "invented": 1.0, "caveats": 0.95,
        "tools": 1.0,
    }  # fmt: skip
    del runs["lookup-01"]
    assert not grade.report(runs)["passed"]
