"""Ask about ACOs: recorded answers for anyone, live ones with the visitor's own key."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, StringConstraints

from app.aco import agent, caveats, recordings
from app.aco.answer import Refusal, cited
from app.aco.caveats import Caveat
from app.aco.evidence import Evidence
from app.ai.providers import USER_KEY_HEADER, get_provider
from app.config import Settings, get_settings

router = APIRouter(prefix="/v1/aco")


class Recorded(BaseModel):
    id: str
    type: str
    question: str


class Questions(BaseModel):
    live: bool
    """Whether this deployment answers new questions with the visitor's key."""
    max_calls: int = agent.MAX_CALLS
    questions: list[Recorded]


class Step(BaseModel):
    name: str
    arguments: dict[str, Any]
    result: dict[str, Any]


class Reply(BaseModel):
    id: str | None = None
    question: str
    text: str
    refused: Refusal | None
    numbers: list[Evidence]
    caveats: list[Caveat]
    steps: list[Step]
    models: list[str]
    usage: agent.Usage
    recorded_at: str | None = None
    checks: dict[str, bool] | None = None
    """How the recorded answer did against the answer key. Live answers have no key."""


class Ask(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]


def _reply(out: agent.Outcome, **recorded: Any) -> Reply:
    return Reply(
        question=out.question,
        text=out.answer.text,
        refused=out.answer.refused,
        numbers=cited(out.answer, out.tool_calls),
        caveats=[Caveat(id=c, text=caveats.TEXT[c]) for c in out.answer.caveats],
        steps=[Step(**c) for c in out.tool_calls],
        models=out.models,
        usage=out.usage,
        **recorded,
    )


@router.get("/questions")
async def questions(settings: Annotated[Settings, Depends(get_settings)]) -> Questions:
    kept = recordings.load().values()
    return Questions(
        live=settings.ai_mode == "byok",
        questions=[Recorded(id=r.id, type=r.type, question=r.question) for r in kept],
    )


@router.get("/questions/{question_id}")
async def recorded(question_id: str) -> Reply:
    r = recordings.load().get(question_id)
    if r is None:
        raise HTTPException(404, "No recorded answer by that name.")
    return _reply(r, id=r.id, recorded_at=r.recorded_at, checks=r.checks)


@router.post("/ask")
async def ask(
    body: Ask,
    settings: Annotated[Settings, Depends(get_settings)],
    user_key: Annotated[str | None, Header(alias=USER_KEY_HEADER)] = None,
) -> Reply:
    async with get_provider(settings, user_key).session() as send:
        return _reply(await agent.run(body.question, send))
