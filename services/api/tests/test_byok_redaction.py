"""Guardrail: a visitor's BYOK key must never appear in logs or persist after the request.

The request runs through the real Anthropic SDK (mock HTTP transport), with
DEBUG logging on for the SDK and HTTP layers, plus a deliberately careless
logger that dumps request headers and an exception message containing the key.
"""

import logging

import anthropic
import httpx2
import pytest

from app.ai import providers
from app.ai.providers import USER_KEY_HEADER
from app.logging import REDACTED
from app.main import app

# One key matches the sk-ant- pattern; the other only the per-request exact match.
KEYS = ["sk-ant-api03-FAKEKEYfortests_0123456789", "user-supplied-key-without-prefix-42"]

MESSAGE = {
    "id": "msg_test",
    "type": "message",
    "role": "assistant",
    "model": "claude-opus-5-5",
    "content": [{"type": "text", "text": "hello from the mock"}],
    "stop_reason": "end_turn",
    "stop_sequence": None,
    "usage": {"input_tokens": 5, "output_tokens": 5},
}


@pytest.fixture
def mock_anthropic(monkeypatch):
    seen_keys: list[str] = []
    careless = logging.getLogger("careless.thirdparty")

    def handler(request: httpx2.Request) -> httpx2.Response:
        sent = request.headers.get("x-api-key") or request.headers.get("authorization", "")
        sent = sent.removeprefix("Bearer ")
        seen_keys.append(sent)
        careless.debug("outgoing headers: %s", dict(request.headers))
        try:
            raise RuntimeError(f"pretend failure using key {sent}")
        except RuntimeError:
            careless.exception("swallowed error")
        return httpx2.Response(200, json=MESSAGE)

    real_client = anthropic.AsyncAnthropic

    def client_with_mock_transport(**kwargs):
        transport = httpx2.MockTransport(handler)
        http_client = anthropic.DefaultAsyncHttpxClient(transport=transport)
        return real_client(**kwargs, http_client=http_client)

    monkeypatch.setattr(providers.anthropic, "AsyncAnthropic", client_with_mock_transport)
    return seen_keys


@pytest.mark.parametrize("key", KEYS)
def test_byok_key_is_redacted_from_logs(key, make_client, mock_anthropic, caplog):
    caplog.set_level(logging.DEBUG)

    r = make_client(ai_mode="byok").post(
        "/v1/ai/complete", json={"prompt": "hi"}, headers={USER_KEY_HEADER: key}
    )

    assert r.status_code == 200, r.text
    assert r.json()["text"] == "hello from the mock"
    assert mock_anthropic == [key], "the key should be sent to Anthropic exactly once"

    assert key not in caplog.text
    for record in caplog.records:
        assert key not in record.getMessage()
        assert key not in (record.exc_text or "")
    # Prove the careless logs were emitted and redacted, not just absent.
    assert REDACTED in caplog.text
    assert key not in r.text


@pytest.mark.parametrize("key", KEYS)
def test_byok_key_is_not_persisted(key, make_client, mock_anthropic):
    from app.config import get_settings

    client = make_client(ai_mode="byok")
    client.post("/v1/ai/complete", json={"prompt": "hi"}, headers={USER_KEY_HEADER: key})

    assert key not in repr(vars(app.state))
    assert key not in repr(vars(providers))
    assert key not in repr(get_settings())
    assert key not in repr(providers.ByokProvider(api_key=key, model="m"))
