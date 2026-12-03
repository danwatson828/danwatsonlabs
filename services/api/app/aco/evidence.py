"""Every number a tool returned, with what it is and which CMS column it came from."""

from collections.abc import Iterator
from typing import Any

from pydantic import BaseModel

from app.aco.fields import FIELDS, Field


class Evidence(BaseModel):
    label: str
    value: float
    unit: str
    aco_id: str | None = None
    aco_name: str | None = None
    period: str | None = None
    file: str
    performance_year: int
    column: str
    """`calculated` for the payment engine's figures, which aren't CMS's."""

    @property
    def where(self) -> tuple[str, int, str]:
        return self.file, self.performance_year, self.column


# The engine starts from this column; the tools don't offer it as a question.
_INPUTS = FIELDS | {
    "ed_visits_admitted": Field(
        "ED visits that led to admission", "per_1000_person_years", "Part of ED visits."
    )
}
_SUMMARY = {
    "n": "ACOs counted",
    "without_value": "ACOs with no value",
    "mean": "Mean",
    "median": "Median",
    "total": "Total",
    "lowest": "Lowest",
    "highest": "Highest",
    "positive": "ACOs above zero",
    "negative": "ACOs below zero",
}
_RANK = {
    "ranked": ("ACOs ranked", "acos"),
    "without_value": ("ACOs with no value", "acos"),
    "left_mid_year": ("ACOs that left mid-year", "acos"),
    "position": ("Place", "place"),
}
_SCENARIO = {
    "net": "Net savings in this what-if",
    "change": "Change in net savings",
    "low": "Net savings, low end of range",
    "high": "Net savings, high end of range",
    "baseline.net_savings": "Net savings before the change",
    "spend_change": "Change in spend",
    "benchmark_change": "Change in benchmark",
    "observed.net": "Net savings if gross moved as observed",
}


def _is_number(x: Any) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _flat(x: Any, path: str = "") -> Iterator[tuple[str, float]]:
    if isinstance(x, dict):
        for k, v in x.items():
            yield from _flat(v, f"{path}.{k}" if path else k)
    elif isinstance(x, list):
        for v in x:
            yield from _flat(v, path)
    elif _is_number(x):
        yield path, x


def _of(label: str, value: float, unit: str, source: dict, row: dict) -> Evidence:
    who = {k: row.get(k) for k in ("aco_id", "aco_name", "period")}
    return Evidence(label=label, value=value, unit=unit, **who, **source)


def evidence(call: dict[str, Any]) -> Iterator[Evidence]:
    """From one tool call, {"name", "arguments", "result"}. Definitions and names have none."""
    name, r = call["name"], call.get("result") or {"error": None}
    if "error" in r or name in ("find_aco", "define"):
        return
    if name == "scenario":
        yield from _scenario(r)
        return
    label, unit = FIELDS[r["field"]].label, r["unit"]
    for row in [r] if name == "lookup" else r.get("values") or r.get("rows") or []:
        if _is_number(row["value"]):
            yield _of(label, row["value"], unit, row["source"], row)
    if name in ("compare", "trend") and r["difference"] is not None:
        # A difference comes from several values, so any of their sources can stand for it.
        for row in reversed(r["values"]):
            if row["source"]:
                yield _of(f"{label}, difference", r["difference"], unit, row["source"], {})
    if name == "summarize":
        for key, what in _SUMMARY.items():
            if r[key] is not None:
                counted = key in ("n", "without_value", "positive", "negative")
                yield _of(
                    f"{label}: {what.lower() if not counted else what}",
                    r[key],
                    "acos" if counted else unit,
                    r["source"],
                    {"period": r["period"]},
                )
    if name == "rank":
        for key, (what, kind) in _RANK.items():
            if r[key] is not None:
                yield _of(f"{label}: {what}", r[key], kind, r["source"], {"period": r["period"]})


def _scenario(r: dict) -> Iterator[Evidence]:
    rest = {k: v for k, v in r.items() if k not in ("inputs", "source", "caveats")}
    for path, value in _flat(rest):
        share = path.startswith(("levers.", "returning_care.")) or path.endswith(".rate")
        label = _SCENARIO.get(path, path.replace(".", ", ").replace("_", " ").capitalize())
        yield _of(label, value, "fraction" if share else "dollars", r["source"], r)
    for i in r["inputs"]:
        if _is_number(i["value"]):
            f = _INPUTS[i["field"]]
            yield _of(f.label, i["value"], f.unit, i["source"], r)
