"""A stand-in for Claude: real SDK message types, scripted replies. None is a recorded run."""

import json
from copy import deepcopy
from typing import Any

from anthropic.types.beta import BetaMessage


def message(content: list[dict], stop: str, model: str = "claude-opus-5-5") -> dict:
    return {
        "id": "msg_fake",
        "type": "message",
        "role": "assistant",
        "model": model,
        "content": content,
        "stop_reason": stop,
        "stop_sequence": None,
        "usage": {
            "input_tokens": 10,
            "output_tokens": 5,
            "cache_read_input_tokens": 3,
            "cache_creation_input_tokens": 2,
        },
    }


def asks(*calls: tuple[str, dict], **kw: Any) -> dict:
    """A turn that calls tools."""
    blocks = [
        {"type": "tool_use", "id": f"toolu_{i}_{name}", "name": name, "input": args}
        for i, (name, args) in enumerate(calls)
    ]
    return message(
        [{"type": "thinking", "thinking": "", "signature": "s"}, *blocks], "tool_use", **kw
    )


def answers(text: str, numbers: tuple[tuple, ...] = (), refused: str | None = None) -> dict:
    """A final turn. Numbers are (value, file, year, column)."""
    keys = ("value", "file", "performance_year", "column")
    body = {
        "text": text,
        "numbers": [dict(zip(keys, n, strict=True)) for n in numbers],
        "refused": refused,
    }
    return message([{"type": "text", "text": json.dumps(body)}], "end_turn")


class FakeModel:
    def __init__(self, *replies: dict) -> None:
        self.replies = list(replies)
        self.requests: list[dict] = []

    async def __call__(self, **request: Any) -> BetaMessage:
        self.requests.append(deepcopy(request))
        return BetaMessage.model_validate(self.replies.pop(0))
