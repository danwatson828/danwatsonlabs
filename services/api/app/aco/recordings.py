"""Recorded runs: real answers from a real model, replayed for free (ADR-002).

Written only by app/aco/record.py. Never by hand.
"""

import json
from functools import cache
from pathlib import Path

from app.aco import agent

DIR = Path(__file__).parents[1] / "ai" / "replays" / "aco"


class Recording(agent.Outcome):
    id: str
    type: str
    recorded_at: str
    contract: str
    checks: dict[str, bool]
    """The run's grade against the answer key."""


@cache
def load() -> dict[str, Recording]:
    """Every recording, by question. Reads the folder, so no request names a path."""
    found = [Recording.model_validate_json(p.read_text()) for p in sorted(DIR.glob("*.json"))]
    return {r.id: r for r in found}


def of(question_id: str, out: agent.Outcome, recorded_at: str) -> Recording:
    """A run with its grade. Needs the answer key, which the API's image doesn't carry."""
    from app.aco import grade

    question = next(q for q in grade.questions() if q["id"] == question_id)
    run = grade.Run(question_id=question_id, tool_calls=out.tool_calls, answer=out.answer)
    return Recording(
        **out.model_dump(exclude={"question"}),
        id=question_id,
        type=question["type"],
        question=question["question"],
        recorded_at=recorded_at,
        contract=agent.contract(),
        checks=grade.grade(question, run),
    )


def save(recording: Recording) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    text = json.dumps(recording.model_dump(), indent=2, ensure_ascii=False)
    (DIR / f"{recording.id}.json").write_text(text + "\n")
