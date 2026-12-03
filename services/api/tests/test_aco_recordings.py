"""Committed recordings still hold. There may be none: they are only ever made by a real run."""

import pytest

from app.aco import agent, answer, grade, recordings, tools

KEPT = recordings.load()
KEY = {q["id"]: q for q in grade.questions()}


@pytest.mark.parametrize("r", KEPT.values(), ids=lambda r: r.id)
def test_recording(r):
    assert r.contract == agent.contract(), "the prompt or tools changed: record it again"
    assert r.question == KEY[r.id]["question"]
    assert r.type == KEY[r.id]["type"]
    for c in r.tool_calls:
        assert tools.call(c["name"], c["arguments"]) == c["result"]
    assert answer.problems(r.question, r.answer, r.tool_calls) == []
    run = grade.Run(question_id=r.id, tool_calls=r.tool_calls, answer=r.answer)
    assert r.checks == grade.grade(KEY[r.id], run)


def test_only_json_for_known_questions_is_there():
    assert set(KEPT) <= set(KEY)
    assert {p.stem for p in recordings.DIR.glob("*")} - {".gitkeep"} == set(KEPT)
