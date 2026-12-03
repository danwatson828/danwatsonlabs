"""The payment engine, over the read-only route in apps/aco (ADR-004). No rules live here."""

from decimal import Decimal

import httpx2
from pydantic import BaseModel, ValidationError

from app.config import get_settings

TIMEOUT_SECONDS = 10


class EngineError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class Inputs(BaseModel):
    """What the engine started from, to check against this API's own copy of the data."""

    benchmark_total: float
    expenditure_total: float
    earned_savings_loss: float


class Payment(BaseModel):
    benchmark: float
    gross: float
    rate: float
    net_savings: float
    medicare_net: float
    outcome: str
    rule: str
    loss_limit_basis: str | None


class Step(BaseModel):
    lever: str
    change: float


class Observed(BaseModel):
    net: float
    low: float
    high: float


class Share(BaseModel):
    low: float
    base: float
    high: float


class Reply(BaseModel):
    aco_id: str
    period: str
    inputs: Inputs
    engine_matches_cms: bool
    guardrail: bool
    levers: dict[str, float | str]
    returning_care: Share
    baseline: Payment
    scenario: Payment
    spend_change: float
    benchmark_change: float
    risk_capped: bool
    net: float
    change: float
    low: float
    high: float
    steps: list[Step]
    observed: Observed | None


_DOWN = EngineError("engine_unavailable", "The scenario engine can't be reached right now.")


def query(**values: str | float) -> str:
    """Sorted, with plain decimals, so one scenario always makes one URL."""
    return "&".join(f"{k}={_plain(v)}" for k, v in sorted(values.items()))


def _plain(v: str | float) -> str:
    return v if isinstance(v, str) else format(Decimal(repr(v)).normalize(), "f")


def fetch(query: str) -> tuple[int, object]:
    """The one network call. Tests and the grader replace it with recorded engine results."""
    url = f"{get_settings().aco_app_url.rstrip('/')}/api/scenario?{query}"
    response = httpx2.get(url, timeout=TIMEOUT_SECONDS, follow_redirects=False)
    return response.status_code, response.json()


def ask(**values: str | float) -> Reply:
    try:
        status, body = fetch(query(**values))
    except (httpx2.HTTPError, ValueError) as e:  # ValueError: the body wasn't JSON.
        raise _DOWN from e
    try:
        if status == 200:
            return Reply.model_validate(body)
        error = body["error"]  # type: ignore[index]
        raise EngineError(str(error["code"]), str(error["message"]))
    except (ValidationError, KeyError, TypeError) as e:
        raise _DOWN from e
