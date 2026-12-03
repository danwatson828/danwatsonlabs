"""Typed, read-only questions the agent may ask of the dataset.

Arithmetic happens here, never in the model. Every number comes with the CMS file, performance year
and column it came from, and with the caveats it needs.
"""

from collections.abc import Callable
from statistics import fmean, median
from typing import Literal

from pydantic import BaseModel, ConfigDict, ValidationError, model_validator
from pydantic import Field as Arg

from app.aco import caveats, dataset, engine
from app.aco.caveats import Caveat
from app.aco.fields import FIELDS


class ToolError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class Source(BaseModel):
    file: str
    performance_year: int
    column: str


class Value(BaseModel):
    aco_id: str
    aco_name: str
    period: str
    track: str | None
    value: float | bool | None
    missing: str | None = None
    source: Source | None


class Result(BaseModel):
    field: str
    unit: str
    caveats: list[Caveat] = []


class Lookup(Result, Value):
    pass


class Values(Result):
    values: list[Value]
    difference: float | None = None
    """Trend: last value minus first. Compare: highest minus lowest."""


class Ranking(Result):
    period: str
    order: str
    rows: list[Value]
    ranked: int
    without_value: int
    left_mid_year: int
    position: int | None = None
    """The asked-about ACO's place, ties sharing the better one."""
    source: Source


class Summary(Result):
    period: str
    n: int
    without_value: int
    mean: float | None
    median: float | None
    total: float | None
    lowest: float | None
    highest: float | None
    positive: int
    negative: int
    source: Source


class Candidate(BaseModel):
    aco_id: str
    names: list[str]
    first_year: int
    last_year: int


class Found(BaseModel):
    total: int
    candidates: list[Candidate]


class Definition(BaseModel):
    field: str
    label: str
    unit: str
    definition: str
    columns: dict[str, str]
    """CMS column by period. A period not listed has no such column."""


class Input(BaseModel):
    field: str
    value: float | bool | str | None
    source: Source


class Scenario(BaseModel):
    """Every figure is in dollars. `source` says what they were calculated from; none is CMS's."""

    aco_id: str
    aco_name: str
    period: str
    track: str
    levers: dict[str, float | str]
    net: float
    """Net savings after program cost, with every lever applied."""
    change: float
    low: float
    high: float
    """10th to 90th percentile of the returning-care and ED-cost assumptions only."""
    baseline: engine.Payment
    scenario: engine.Payment
    spend_change: float
    benchmark_change: float
    risk_capped: bool
    steps: list[engine.Step]
    observed: engine.Observed | None
    """Net savings if gross moved as it has across ACOs. An association."""
    returning_care: engine.Share
    inputs: list[Input]
    source: Source
    caveats: list[Caveat]


# --- helpers ---


def _field(name: str) -> None:
    if name not in FIELDS:
        raise ToolError("unknown_field", f"No field '{name}'. Known: {', '.join(FIELDS)}.")


def _period(period: str) -> None:
    if period not in dataset.periods():
        raise ToolError(
            "unknown_period", f"No period '{period}'. Known: {', '.join(dataset.periods())}."
        )


def _known(aco_id: str) -> None:
    if not any(a["aco_id"] == aco_id for a in dataset.acos()):
        raise ToolError("unknown_aco", f"No ACO '{aco_id}'. Use find_aco to look one up.")


def _published(field: str, period: str) -> str:
    _field(field)
    _period(period)
    column = dataset.column(period, field)
    if column is None:
        raise ToolError("not_published", f"The {period} results file has no {field}.")
    return column


def _source(row: dict, column: str) -> Source:
    return Source(file=row["source_file"], performance_year=row["performance_year"], column=column)


def _value(aco_id: str, field: str, period: str) -> Value:
    """Null with a reason when there is no row, no column or no number."""
    row = dataset.rows(period).get(aco_id)
    column = dataset.column(period, field)
    base = {"aco_id": aco_id, "period": period}
    if row is None:
        name = next(a["aco_name"] for a in dataset.acos() if a["aco_id"] == aco_id)
        return Value(
            **base, aco_name=name, track=None, value=None, missing="not_in_file", source=None
        )
    base |= {"aco_name": row["aco_name"], "track": row.get("track")}
    if column is None:
        return Value(**base, value=None, missing="not_published", source=None)
    value = row.get(field)
    return Value(
        **base,
        value=value,
        missing=dataset.reason(period, aco_id, field) if value is None else None,
        source=_source(row, column),
    )


def _caveats(field: str, values: list[Value]) -> list[Caveat]:
    used = [v for v in values if v.missing not in ("not_in_file",)]
    rows = [dataset.rows(v.period)[v.aco_id] for v in used]
    return caveats.for_(field, [v.period for v in used], rows)


def _difference(values: list[Value], found: list[Caveat], ordered: bool) -> float | None:
    have = [v.value for v in values if v.value is not None]
    if len(have) < 2 or any(isinstance(v, bool) for v in have):
        return None
    if any(c.id == "quality_regime" for c in found):
        return None
    return have[-1] - have[0] if ordered else max(have) - min(have)


def _select(period: str, track: str | None, revenue: str | None, state: str | None) -> list[dict]:
    """ACOs matching the filters. States are service area from 2022, residence before."""
    states = "service_area_states" if period >= "2022" else "beneficiary_states"
    return [
        r
        for r in dataset.rows(period).values()
        if (track is None or r.get("track") == track)
        and (revenue is None or r.get("revenue_category") == revenue)
        and (state is None or state in (r.get(states) or []))
    ]


# --- tools ---

Id = Arg(description="CMS ACO ID, like A1001.", pattern=r"^A\d{4}$")
Name = Arg(description="One of: " + ", ".join(FIELDS) + ".")
Period = Arg(description="Performance year, like 2025. PY2019 is 2019 and 2019A.")
Track = Arg(default=None, description="Like ENHANCED or BASIC_E.")
Revenue = Arg(default=None, description="low or high.")
State = Arg(default=None, description="Two-letter code.")


class Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


class FindArgs(Args):
    text: str = Arg(min_length=2, description="Part of a name, current or past, or an ACO ID.")
    limit: int = Arg(default=10, ge=1, le=25)


def find_aco(text: str, limit: int = 10) -> Found:
    """Find ACOs by name or ID. Names change, so past names match too."""
    q = text.strip().lower()
    hits = []
    for a in dataset.acos():
        names = list(dict.fromkeys([a["aco_name"], *[n["name"] for n in a.get("names") or []]]))
        matched = [n for n in names if q in n.lower()]
        if matched or q == a["aco_id"].lower():
            hits.append(
                Candidate(
                    aco_id=a["aco_id"],
                    names=matched or names,
                    first_year=a["first_year"],
                    last_year=a["last_year"],
                )
            )
    return Found(total=len(hits), candidates=hits[:limit])


class LookupArgs(Args):
    aco_id: str = Id
    field: str = Name
    period: str = Period


def lookup(aco_id: str, field: str, period: str) -> Lookup:
    """One value for one ACO in one year."""
    _published(field, period)
    _known(aco_id)
    v = _value(aco_id, field, period)
    return Lookup(
        **v.model_dump(), field=field, unit=FIELDS[field].unit, caveats=_caveats(field, [v])
    )


class CompareArgs(Args):
    aco_ids: list[str] = Arg(min_length=2, max_length=6)
    field: str = Name
    period: str = Period


def compare(aco_ids: list[str], field: str, period: str) -> Values:
    """One field for several ACOs in one year."""
    _published(field, period)
    for a in aco_ids:
        _known(a)
    values = [_value(a, field, period) for a in aco_ids]
    found = _caveats(field, values)
    return Values(
        field=field,
        unit=FIELDS[field].unit,
        values=values,
        difference=_difference(values, found, ordered=False),
        caveats=found,
    )


class TrendArgs(Args):
    aco_id: str = Id
    field: str = Name
    periods: list[str] = Arg(min_length=2, max_length=14)


def trend(aco_id: str, field: str, periods: list[str]) -> Values:
    """One field for one ACO over several years. Years with no value are kept, with the reason."""
    _field(field)
    for p in periods:
        _period(p)
    _known(aco_id)
    values = [_value(aco_id, field, p) for p in periods]
    found = _caveats(field, values)
    return Values(
        field=field,
        unit=FIELDS[field].unit,
        values=values,
        difference=_difference(values, found, ordered=True),
        caveats=found,
    )


class RankArgs(Args):
    field: str = Name
    period: str = Period
    order: Literal["highest", "lowest"]
    n: int = Arg(default=5, ge=1, le=25)
    track: str | None = Track
    revenue: Literal["low", "high"] | None = Revenue
    state: str | None = State
    aco_id: str | None = Arg(default=None, description="Also give this ACO's place.")


def rank(
    field: str,
    period: str,
    order: str,
    n: int = 5,
    track: str | None = None,
    revenue: str | None = None,
    state: str | None = None,
    aco_id: str | None = None,
) -> Ranking:
    """The highest or lowest ACOs on a field in one year. ACOs that left mid-year aren't ranked."""
    column = _published(field, period)
    chosen = _select(period, track, revenue, state)
    whole = [r for r in chosen if not r.get("mid_year_termination")]
    have = [r for r in whole if r.get(field) is not None]
    if not have:
        raise ToolError("no_match", "No ACO matches those filters with a value.")
    sign = -1 if order == "highest" else 1
    have.sort(key=lambda r: (sign * r[field], r["aco_id"]))
    position = None
    if aco_id is not None:
        _known(aco_id)
        mine = next((r for r in have if r["aco_id"] == aco_id), None)
        if mine is not None:
            position = 1 + sum(sign * r[field] < sign * mine[field] for r in have)
    top = have[:n]
    return Ranking(
        field=field,
        unit=FIELDS[field].unit,
        period=period,
        order=order,
        rows=[_value(r["aco_id"], field, period) for r in top],
        ranked=len(have),
        without_value=len(whole) - len(have),
        left_mid_year=len(chosen) - len(whole),
        position=position,
        source=_source(have[0], column),
        caveats=caveats.for_(field, [period], top),
    )


class SummarizeArgs(Args):
    field: str = Name
    period: str = Period
    track: str | None = Track
    revenue: Literal["low", "high"] | None = Revenue
    state: str | None = State


def summarize(
    field: str,
    period: str,
    track: str | None = None,
    revenue: str | None = None,
    state: str | None = None,
) -> Summary:
    """Count, mean, median, total and range of a field over ACOs in one year. Not size-weighted."""
    column = _published(field, period)
    chosen = _select(period, track, revenue, state)
    v = [r[field] for r in chosen if r.get(field) is not None]
    if not v:
        raise ToolError("no_match", "No ACO matches those filters with a value.")
    rate = FIELDS[field].unit != "dollars" and FIELDS[field].unit != "people"
    return Summary(
        field=field,
        unit=FIELDS[field].unit,
        period=period,
        n=len(v),
        without_value=len(chosen) - len(v),
        mean=fmean(v),
        median=median(v),
        # A sum of rates means nothing.
        total=None if rate else sum(v),
        lowest=min(v),
        highest=max(v),
        positive=sum(x > 0 for x in v),
        negative=sum(x < 0 for x in v),
        source=_source(chosen[0], column),
        caveats=caveats.for_(field, [period], []),
    )


class DefineArgs(Args):
    field: str = Name


def define(field: str) -> Definition:
    """What a field means, its unit, and the CMS column behind it in each year."""
    _field(field)
    f = FIELDS[field]
    found = {p: c for p in dataset.periods() if (c := dataset.column(p, field))}
    return Definition(
        field=field, label=f.label, unit=f.unit, definition=f.definition, columns=found
    )


Change = Arg(default=None, ge=-1, le=1, description="Relative change: -0.1 is 10% lower.")
_USED = {
    "admissions": ["person_years", "admissions", "spend_inpatient"],
    "snf_stays": ["person_years", "snf_discharges", "spend_snf"],
    "snf_length_of_stay": ["person_years", "snf_length_of_stay", "spend_snf"],
    "ed_visits": ["person_years", "ed_visits", "ed_visits_admitted"],
}


class ScenarioArgs(Args):
    aco_id: str = Id
    period: Literal["2022", "2023", "2024", "2025"]
    admissions: float | None = Change
    snf_stays: float | None = Change
    snf_length_of_stay: float | None = Change
    ed_visits: float | None = Change
    quality_standard: Literal["met", "alternative", "not_met"] | None = None
    quality_score: float | None = Arg(default=None, ge=0, le=100)
    risk_score: float | None = Arg(
        default=None, ge=-1, le=1, description="Relative change in documented risk scores."
    )
    program_cost: float | None = Arg(
        default=None, ge=0, le=1e11, description="Dollars a year, taken off after every rule."
    )

    @model_validator(mode="after")
    def some_lever(self) -> "ScenarioArgs":
        if not self.model_dump(exclude={"aco_id", "period"}, exclude_none=True):
            raise ValueError("give at least one lever")
        return self


def scenario(aco_id: str, period: str, **levers: float | str | None) -> Scenario:
    """Net savings for one ACO and year if use, quality, risk coding or program cost were different.
    Worked under that year's payment rules. Not a forecast."""
    _known(aco_id)
    row = dataset.rows(period).get(aco_id)
    if row is None:
        raise ToolError("unknown_aco", f"{aco_id} isn't in the {period} results file.")
    given = {k: v for k, v in levers.items() if v is not None}
    try:
        reply = engine.ask(aco=aco_id, year=period, **given)
    except engine.EngineError as e:
        raise ToolError(e.code, e.message) from e
    # The app and the API deploy separately, so they can briefly hold different data.
    if (reply.aco_id, reply.period) != (aco_id, period) or any(
        row[field] != value for field, value in reply.inputs.model_dump().items()
    ):
        raise ToolError("data_mismatch", "The engine is using different data. Try again later.")
    fields = ["benchmark_total", "expenditure_total", "minimum_savings_rate", "quality_score"]
    fields += ["met_quality_standard", "earned_savings_loss"]
    fields += [f for k in given for f in _USED.get(k, [])]
    return Scenario(
        **reply.model_dump(
            exclude={"inputs", "engine_matches_cms", "guardrail", "aco_id", "period"}
        ),
        aco_id=aco_id,
        aco_name=row["aco_name"],
        period=period,
        track=row["track"],
        inputs=[
            Input(field=f, value=row[f], source=_source(row, dataset.column(period, f)))
            for f in dict.fromkeys(fields)
        ],
        source=_source(row, "calculated"),
        caveats=caveats.for_scenario(reply, row),
    )


TOOLS: dict[str, tuple[Callable[..., BaseModel], type[Args]]] = {
    "find_aco": (find_aco, FindArgs),
    "lookup": (lookup, LookupArgs),
    "compare": (compare, CompareArgs),
    "trend": (trend, TrendArgs),
    "rank": (rank, RankArgs),
    "summarize": (summarize, SummarizeArgs),
    "define": (define, DefineArgs),
    "scenario": (scenario, ScenarioArgs),
}


def tool_schemas() -> list[dict]:
    return [
        {"name": n, "description": f.__doc__ or "", "input_schema": a.model_json_schema()}
        for n, (f, a) in TOOLS.items()
    ]


def call(name: str, arguments: dict) -> dict:
    """Run a tool the way the agent does. Errors come back as data it can read."""
    if name not in TOOLS:
        return {"error": {"code": "unknown_tool", "message": f"No tool '{name}'."}}
    run, args = TOOLS[name]
    try:
        return run(**args(**arguments).model_dump()).model_dump()
    except ValidationError as e:
        bad = "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors())
        return {"error": {"code": "bad_arguments", "message": bad}}
    except ToolError as e:
        return {"error": {"code": e.code, "message": e.message}}
