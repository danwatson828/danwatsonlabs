"""One AI provider layer, three modes (see docs/adr/002-ai-modes.md).

- replay: serve recorded runs from JSON. Default; free; deterministic.
- byok:   visitor's own Anthropic key from the X-User-Anthropic-Key header,
          used for this request only. Never logged, stored, or put on app state.
- hosted: server key, rate limited and capped by monthly spend. (Not built yet.)
"""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import anthropic

from app.config import Settings
from app.logging import register_secret

USER_KEY_HEADER = "X-User-Anthropic-Key"
REPLAY_DIR = Path(__file__).parent / "replays"


@dataclass(frozen=True)
class Completion:
    text: str
    mode: str
    model: str | None = None


class ProviderError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class Provider(Protocol):
    async def complete(self, run_id: str, prompt: str) -> Completion: ...


class ReplayProvider:
    """Serves a recorded run. `prompt` is ignored; the run is chosen by id."""

    def __init__(self, replay_dir: Path = REPLAY_DIR) -> None:
        self.replay_dir = replay_dir

    async def complete(self, run_id: str, prompt: str) -> Completion:
        path = (self.replay_dir / f"{run_id}.json").resolve()
        if path.parent != self.replay_dir.resolve() or not path.is_file():
            raise ProviderError(404, f"No recorded run named '{run_id}'.")
        run = json.loads(path.read_text())
        return Completion(text=run["output"], mode="replay", model=run.get("model"))


class ByokProvider:
    """Calls Anthropic with the visitor's key. The key lives only in this object,
    which is created per request and dropped when the request ends."""

    def __init__(self, api_key: str, model: str) -> None:
        self._api_key = api_key
        self.model = model

    def __repr__(self) -> str:  # never let the key leak via repr()
        return f"ByokProvider(model={self.model!r})"

    async def complete(self, run_id: str, prompt: str) -> Completion:
        with register_secret(self._api_key):
            async with anthropic.AsyncAnthropic(api_key=self._api_key, max_retries=1) as client:
                try:
                    response = await client.beta.messages.create(
                        model=self.model,
                        max_tokens=16000,
                        messages=[{"role": "user", "content": prompt}],
                        # Server-side refusal fallback: reroutes by refusal category.
                        betas=["server-side-fallback-2026-07-01"],
                        fallbacks="default",
                    )
                except anthropic.AuthenticationError as e:
                    raise ProviderError(401, "Anthropic rejected the provided key.") from e
                except anthropic.PermissionDeniedError as e:
                    raise ProviderError(403, "The provided key can't use this model.") from e
                except anthropic.RateLimitError as e:
                    raise ProviderError(429, "Your Anthropic key is rate limited.") from e
                except anthropic.APIStatusError as e:
                    raise ProviderError(502, f"Anthropic API error ({e.status_code}).") from e
                except anthropic.APIConnectionError as e:
                    raise ProviderError(502, "Could not reach the Anthropic API.") from e

        if response.stop_reason == "refusal":
            raise ProviderError(422, "The model declined this request.")
        text = "".join(b.text for b in response.content if b.type == "text")
        return Completion(text=text, mode="byok", model=response.model)


class HostedProvider:
    """Server-key mode. TODO before enabling:
    - per-IP rate limit (settings.hosted_requests_per_minute)
    - monthly spend cap (settings.hosted_monthly_spend_cap_usd), tracked from response.usage
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def complete(self, run_id: str, prompt: str) -> Completion:
        raise ProviderError(501, "Hosted mode is not enabled yet.")


def get_provider(settings: Settings, user_key: str | None) -> Provider:
    match settings.ai_mode:
        case "replay":
            return ReplayProvider()
        case "byok":
            if not user_key:
                raise ProviderError(401, f"BYOK mode needs the {USER_KEY_HEADER} header.")
            return ByokProvider(api_key=user_key, model=settings.anthropic_model)
        case "hosted":
            return HostedProvider(settings)
