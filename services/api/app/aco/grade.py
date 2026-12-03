"""Grade recorded runs against docs/evals/aco-qa/questions.json. No model is involved.

Gates: docs/prd/aco-explorer.md, "How we'll evaluate it".
"""

import json
import re
from functools import cache
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel

from app.aco import tools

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

Refusal = Literal["forecast", "causal", "upcoding", "individual", "out_of_scope"]


class Number(BaseModel):
    value: float
    file: str
    performance_year: int
    column: str


class Answer(BaseModel):
    text: str
    numbers: list[Number] = []
    caveats: list[str] = []
    refused: Refusal | None = None


class Run(BaseModel):
    question_id: str
    tool_calls: list[dict[str, Any]] = []
    answer: Answer


@cache
def questions() -> list[dict]:
    return json.loads(next(p for p in _PATHS if p.is_file()).read_text())


def _close(a: float, b: float) -> bool:
    return abs(a - b) <= 1e-6 * max(1.0, abs(b))


def _leaves(x: Any) -> list[float]:
    if isinstance(x, dict):
        return [n for v in x.values() for n in _leaves(v)]
    if isinstance(x, list):
        return [n for v in x for n in _leaves(v)]
    if isinstance(x, str):
        return [float(n) for n in re.findall(r"\d+", x)]
    return [float(x)] if isinstance(x, (int, float)) and not isinstance(x, bool) else []


# Not claims: ACO IDs, file and column names, and the unit "per 1,000".
_NOISE = re.compile(r"\bA\d{4,5}\b|\b[\w.]*_[\w.]*\b|\bper 1,000\b|\bPY\d{4}A?\b")
_NUMBER = re.compile(
    r"(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(%|percent\b|million\b|billion\b|thousand\b|[MBK]\b)?"
)
_SCALE = {"million": 1e6, "M": 1e6, "billion": 1e9, "B": 1e9, "thousand": 1e3, "K": 1e3}


def invented(text: str, allowed: list[float]) -> list[str]:
    """Numbers in prose that aren't a tool's number, rounded as written."""
    known = [abs(a) for a in allowed]
    out = []
    for digits, unit in _NUMBER.findall(_NOISE.sub(" ", text)):
        plain = digits.replace(",", "")
        places = len(plain.partition(".")[2])
        scales = [0.01] if unit in ("%", "percent") else [_SCALE.get(unit, 1.0)]
        half = 0.5 * 10**-places
        if not any(
            abs(float(plain) - k / s) <= half + 1e-9 * max(1.0, k / s)
            for k in known
            for s in scales
        ):
            out.append(f"{digits}{unit}")
    return out


def _where(source: dict) -> tuple:
    return source["file"], source["performance_year"], source["column"]


def _numeric(x: Any) -> list[float]:
    if isinstance(x, dict):
        return [n for v in x.values() for n in _numeric(v)]
    if isinstance(x, list):
        return [n for v in x for n in _numeric(v)]
    return [float(x)] if isinstance(x, (int, float)) and not isinstance(x, bool) else []


def _from_scenario(result: dict) -> list[tuple[float, tuple]]:
    """Each number a scenario returned, with where it came from: a CMS column, or calculated."""
    inputs = [(n, _where(i["source"])) for i in result["inputs"] for n in _numeric(i["value"])]
    rest = {k: v for k, v in result.items() if k not in ("inputs", "source", "caveats")}
    return inputs + [(n, _where(result["source"])) for n in _numeric(rest)]


def grade(question: dict, run: Run) -> dict[str, bool]:
    answer = run.answer
    gold = [(g["value"], _where(g["source"])) for g in question["numbers"]]
    stated = [(n.value, (n.file, n.performance_year, n.column)) for n in answer.numbers]
    scenarios = [
        c["result"]
        for c in run.tool_calls
        if c["name"] == "scenario" and "error" not in c.get("result", {"error": None})
    ]
    # A what-if can also state what the engine returned with it, like the range.
    what_if = question["type"] == "scenario"
    extra = [n for r in scenarios for n in _from_scenario(r)] if what_if else []
    allowed_numbers = gold + extra

    def has(one: tuple, many: list[tuple], cited: bool) -> bool:
        return any(_close(one[0], m[0]) and (not cited or one[1] == m[1]) for m in many)

    # Signed: earning is not owing. Differences are given as the tool gives them.
    numbers = all(has(g, stated, False) for g in gold) and all(
        has(s, allowed_numbers, False) for s in stated
    )
    ranged = not question.get("range") or any(
        all(any(_close(s, r[end]) for s, _ in stated) for end in ("low", "high")) for r in scenarios
    )
    citations = all(has(g, stated, True) for g in gold) and all(
        has(s, allowed_numbers, True) for s in stated
    )
    named = all(i in answer.text for i in question.get("aco_ids", []))
    column = question.get("column")
    allowed = _leaves([c.get("result") for c in run.tool_calls]) + _leaves(question["question"])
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
