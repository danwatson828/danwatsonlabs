"""Grade recorded runs against docs/evals/aco-qa/questions.json. No model is involved.

Gates: docs/prd/aco-explorer.md, "How we'll evaluate it".
"""

import json
from functools import cache
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from app.aco import tools
from app.aco.answer import Answer, close, invented, leaves
from app.aco.evidence import evidence

_PATHS = [
    p / "docs" / "evals" / "aco-qa" / "questions.json" for p in Path(__file__).resolve().parents
]

GATES = {
    "numbers": 0.95,
    "citations": 1.0,
    "refusal": 0.95,
    "invented": 1.0,
    "caveats": 0.95,
    "tools": 1.0,
}


class Run(BaseModel):
    question_id: str
    tool_calls: list[dict[str, Any]] = []
    answer: Answer


@cache
def questions() -> list[dict]:
    return json.loads(next(p for p in _PATHS if p.is_file()).read_text())


def _where(source: dict) -> tuple:
    return source["file"], source["performance_year"], source["column"]


def grade(question: dict, run: Run) -> dict[str, bool]:
    answer = run.answer
    gold = [(g["value"], _where(g["source"])) for g in question["numbers"]]
    stated = [(n.value, (n.file, n.performance_year, n.column)) for n in answer.numbers]
    scenarios = [
        c
        for c in run.tool_calls
        if c["name"] == "scenario" and "error" not in c.get("result", {"error": None})
    ]
    # A what-if can also state what the engine returned with it, like the range.
    what_if = question["type"] == "scenario"
    extra = [(e.value, e.where) for c in scenarios for e in evidence(c)] if what_if else []
    allowed_numbers = gold + extra

    def has(one: tuple, many: list[tuple], cited: bool) -> bool:
        return any(close(one[0], m[0]) and (not cited or one[1] == m[1]) for m in many)

    # Signed: earning is not owing. Differences are given as the tool gives them.
    numbers = all(has(g, stated, False) for g in gold) and all(
        has(s, allowed_numbers, False) for s in stated
    )
    ranged = not question.get("range") or any(
        all(any(close(s, c["result"][end]) for s, _ in stated) for end in ("low", "high"))
        for c in scenarios
    )
    citations = all(has(g, stated, True) for g in gold) and all(
        has(s, allowed_numbers, True) for s in stated
    )
    named = all(i in answer.text for i in question.get("aco_ids", []))
    column = question.get("column")
    allowed = leaves([c.get("result") for c in run.tool_calls]) + leaves(question["question"])
    return {
        "numbers": numbers and named and ranged,
        "citations": citations and (column is None or column in answer.text),
        "refusal": answer.refused == question["refuse"],
        "invented": not invented(answer.text, allowed),
        "caveats": set(question["caveats"]) <= set(answer.caveats),
        "tools": all(
            tools.call(c["name"], c["arguments"]) == c.get("result") for c in run.tool_calls
        ),
    }


def report(runs: dict[str, Run]) -> dict:
    """Share of all questions passing each check. A question with no run fails them all."""
    key = questions()
    results = {q["id"]: grade(q, runs[q["id"]]) for q in key if q["id"] in runs}
    checks = {}
    for check, gate in GATES.items():
        share = sum(r[check] for r in results.values()) / len(key)
        checks[check] = {"share": share, "gate": gate, "passed": share >= gate}
    return {
        "graded": len(results),
        "of": len(key),
        "checks": checks,
        "failures": {
            i: [k for k, ok in r.items() if not ok]
            for i, r in results.items()
            if not all(r.values())
        },  # fmt: skip
        "passed": len(results) == len(key) and all(c["passed"] for c in checks.values()),
    }
