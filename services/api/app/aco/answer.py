"""What an answer is, and whether code can stand behind it.

The agent checks every answer with this before anyone sees it, and the grader checks it again.
"""

import re
from typing import Any, Literal

from pydantic import BaseModel

from app.aco.evidence import Evidence, evidence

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


def close(a: float, b: float) -> bool:
    return abs(a - b) <= 1e-6 * max(1.0, abs(b))


def leaves(x: Any) -> list[float]:
    if isinstance(x, dict):
        return [n for v in x.values() for n in leaves(v)]
    if isinstance(x, list):
        return [n for v in x for n in leaves(v)]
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


def backing(number: Number, found: list[Evidence]) -> Evidence | None:
    """The tool result behind a cited number: same value, sign and source."""
    cited = (number.file, number.performance_year, number.column)
    return next(
        (e for e in found if close(number.value, e.value) and cited == e.where),
        None,
    )


def cited(answer: Answer, calls: list[dict[str, Any]]) -> list[Evidence]:
    """What each cited number is, in the order the answer lists them."""
    found = [e for c in calls for e in evidence(c)]
    return [e for n in answer.numbers if (e := backing(n, found))]


_YEARS = [float(y) for y in range(2013, 2026)]


def problems(question: str, answer: Answer, calls: list[dict[str, Any]]) -> list[str]:
    """Why an answer can't be shown, in words the model can act on. Empty means it can."""
    if not answer.text.strip():
        return ["The text is empty."]
    asked = leaves(question)
    if answer.refused:
        made_up = invented(answer.text, asked + _YEARS)
        found = ["A refusal can't list numbers."] if answer.numbers else []
        return found + ([f"A refusal can't state {', '.join(made_up)}."] if made_up else [])
    if not calls:
        return ["No tool was used. Use one, even to say what a field means."]
    found = [e for c in calls for e in evidence(c)]
    made_up = invented(answer.text, leaves([c["result"] for c in calls]) + asked)
    out = [f"No tool returned {', '.join(made_up)}, which the text states."] if made_up else []
    out += [
        f"No tool returned {n.value} from {n.file}, {n.performance_year}, {n.column}."
        for n in answer.numbers
        if backing(n, found) is None
    ]
    if found and not answer.numbers and invented(answer.text, asked + _YEARS):
        out.append("The text states figures but numbers is empty. List and cite them.")
    return out
