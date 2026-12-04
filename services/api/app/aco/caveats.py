"""Warnings a reader needs, attached by code so the model can't forget them.

Sources: "Definition changes and traps" in docs/data/aco-sources.md.
"""

from pydantic import BaseModel

from app.aco.engine import Reply
from app.aco.fields import SPEND, USE


class Caveat(BaseModel):
    id: str
    text: str


TEXT = {
    "quality_regime": (
        "CMS scored quality differently through 2020, in 2021-23 and from 2024. Scores "
        "either side of a change aren't comparable."
    ),
    "py2013_months": "PY2013 covers 12, 18 or 21 months depending on the ACO's start date.",
    "py2019_two_files": (
        "PY2019 has two files: 2019, and 2019A for agreements from July 2019. Some ACOs "
        "are in both. Never add or average them."
    ),
    "covid_2023": (
        "PY2023 spend leaves out months with a COVID-19 inpatient episode. Most use measures don't."
    ),
    "left_mid_year": "This ACO left the program mid-year, so its figures cover part of the year.",
    "benchmark_rules": (
        "Agreements that began before 2024 and from 2024 have different benchmark rules."
    ),
    "pc_flex_2025": (
        "This ACO is in ACO Primary Care Flex, whose payments CMS also reports separately."
    ),
    "not_forecast": (
        "Worked under that year's rules with everything else held still. Not a forecast."
    ),
    "benchmark_fixed": (
        "The benchmark is held fixed. Across ACOs, benchmarks have tended to fall when use does, "
        "which the observed figures show. That link is an association."
    ),
    "returning_care": (
        "How much avoided care returns as other care is an assumption. Published studies of SNF "
        "stays read so far run from nothing coming back to about half. None puts dollars on what "
        "replaces a hospital stay."
    ),
    "quality_threshold": (
        "Quality works as a threshold: once the standard is met, a higher score doesn't raise "
        "shared savings. Meeting it depends on more than the total score."
    ),
    "risk_next_year": (
        "Only complete, accurate documentation counts. It raises the benchmark, not savings from "
        "care, up to CMS's cap, and diagnoses count toward the next year's score."
    ),
    "guardrail": (
        "CMS's guardrail applied to this ACO that year and is kept in force, so a gain isn't "
        "shared."
    ),
    "revenue_limit": (
        "The real loss could be smaller: the revenue-based loss limit needs participant revenue, "
        "which isn't public."
    ),
    "engine_differs": "The engine's starting figure differs from what CMS paid this ACO.",
}

_BENCHMARKED = {
    "savings_rate",
    "benchmark_minus_expenditure",
    "generated_savings_loss",
    "earned_savings_loss",
    "benchmark_total",
    "benchmark_updated",
}


USE_LEVERS = {"admissions", "snf_stays", "snf_length_of_stay", "ed_visits"}


def for_(field: str, periods: list[str], rows: list[dict]) -> list[Caveat]:
    found: list[str] = []
    if field in {"quality_score", "met_quality_standard"}:
        regimes = {r["quality_regime"] for r in rows}
        if len(regimes) > 1:
            found.append("quality_regime")
    if "2013" in periods:
        found.append("py2013_months")
    if {"2019", "2019A"} & set(periods):
        found.append("py2019_two_files")
    if "2023" in periods and field in SPEND | USE:
        found.append("covid_2023")
    if any(r.get("mid_year_termination") for r in rows):
        found.append("left_mid_year")
    if field in _BENCHMARKED and len({_era(r) for r in rows} - {None}) > 1:
        found.append("benchmark_rules")
    if field == "earned_savings_loss" and any(r.get("pc_flex") for r in rows):
        found.append("pc_flex_2025")
    return [Caveat(id=c, text=TEXT[c]) for c in found]


def for_scenario(reply: Reply, row: dict) -> list[Caveat]:
    levers = reply.levers
    use = {k: v for k, v in levers.items() if k in USE_LEVERS and v}
    found = [c.id for c in for_("earned_savings_loss", [reply.period], [row])]
    found.append("not_forecast")
    if use:
        found.append("benchmark_fixed")
    if any(v < 0 for k, v in use.items() if k != "ed_visits"):
        found.append("returning_care")
    if {"quality_standard", "quality_score"} & set(levers):
        found.append("quality_threshold")
    if levers.get("risk_score"):
        found.append("risk_next_year")
    if reply.guardrail:
        found.append("guardrail")
    if reply.scenario.loss_limit_basis == "benchmark_only":
        found.append("revenue_limit")
    if not reply.engine_matches_cms:
        found.append("engine_differs")
    return [Caveat(id=c, text=TEXT[c]) for c in found]


def _era(row: dict) -> str | None:
    start = row.get("current_start_date")
    return None if start is None else "new" if start >= "2024-01-01" else "old"
