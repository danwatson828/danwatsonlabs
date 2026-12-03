"""Guardrail: a visitor's BYOK key must never appear in logs or persist after the request.

The request runs through the real Anthropic SDK (mock HTTP transport), with
DEBUG logging on for the SDK and HTTP layers, plus a deliberately careless
logger that dumps request headers and an exception message containing the key.
"""

import logging

import anthropic
import httpx2
import pytest

from app.aco import agent, engine, recordings, routes
from app.ai import providers
from app.ai.providers import USER_KEY_HEADER
from app.logging import REDACTED
from app.main import app
from tests.fake_model import answers, asks

# Before any fixture replaces it: the agent's only other outgoing call.
real_fetch = engine.fetch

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


# --- the ACO agent: several calls to Anthropic in one request, and one to another service ---

WHAT_IF = {"aco_id": "A1001", "period": "2025", "admissions": -0.1}


@pytest.fixture
def mock_agent(monkeypatch, recorded_engine):
    """Real SDK, loop, tools and engine client. Both networks are stand-ins that log carelessly."""
    to_anthropic: list[str] = []
    to_engine: list[str] = []
    careless = logging.getLogger("careless.thirdparty")
    recorded = engine.fetch
    replies = [asks(("scenario", WHAT_IF)), answers("The engine's answer is beside this.")]
    reply_status = [200, 200]

    def handler(request: httpx2.Request) -> httpx2.Response:
        sent = request.headers.get("x-api-key") or request.headers.get("authorization", "")
        sent = sent.removeprefix("Bearer ")
        to_anthropic.append(sent)
        careless.debug("outgoing headers: %s", dict(request.headers))
        careless.debug("outgoing body: %s", request.content)
        status = reply_status.pop(0)
        if status != 200:
            error = {"type": "authentication_error", "message": f"invalid x-api-key {sent}"}
            return httpx2.Response(status, json={"type": "error", "error": error})
        return httpx2.Response(200, json=replies.pop(0))

    real_client = anthropic.AsyncAnthropic

    def client_with_mock_transport(**kwargs):
        transport = httpx2.MockTransport(handler)
        http_client = anthropic.DefaultAsyncHttpxClient(transport=transport)
        return real_client(**kwargs, http_client=http_client)

    def get(url: str, **kwargs):
        to_engine.append(repr((url, kwargs)))
        careless.debug("engine call: %s %s", url, kwargs)
        status, body = recorded(url.partition("?")[2])
        return httpx2.Response(status, json=body)

    monkeypatch.setattr(providers.anthropic, "AsyncAnthropic", client_with_mock_transport)
    monkeypatch.setattr(engine, "fetch", real_fetch)
    monkeypatch.setattr(engine.httpx2, "get", get)
    return to_anthropic, to_engine, reply_status


def ask_agent(make_client, key):
    return make_client(ai_mode="byok").post(
        "/v1/aco/ask", json={"question": "Admissions 10% lower?"}, headers={USER_KEY_HEADER: key}
    )


@pytest.mark.parametrize("key", KEYS)
def test_agent_key_is_redacted_and_goes_only_to_anthropic(key, make_client, mock_agent, caplog):
    caplog.set_level(logging.DEBUG)
    to_anthropic, to_engine, _ = mock_agent

    r = ask_agent(make_client, key)

    assert r.status_code == 200, r.text
    assert r.json()["steps"][0]["result"]["net"], "the what-if reached the engine"
    assert to_anthropic == [key, key], "once for each turn of the loop"
    assert len(to_engine) == 1
    assert key not in to_engine[0]
    assert key not in r.text
    assert key not in caplog.text
    for record in caplog.records:
        assert key not in record.getMessage()
        assert key not in (record.exc_text or "")
    assert REDACTED in caplog.text


@pytest.mark.parametrize("key", KEYS)
def test_agent_key_is_not_persisted(key, make_client, mock_agent):
    before = {p: p.read_bytes() for p in recordings.DIR.glob("**/*") if p.is_file()}
    assert ask_agent(make_client, key).status_code == 200

    for module in (agent, engine, recordings, routes, providers):
        assert key not in repr(vars(module))
    assert key not in repr(vars(app.state))
    assert {p: p.read_bytes() for p in recordings.DIR.glob("**/*") if p.is_file()} == before


@pytest.mark.parametrize("key", KEYS)
def test_agent_key_is_not_echoed_by_an_error(key, make_client, mock_agent, caplog):
    """Anthropic's own error repeats the key, part-way through the loop."""
    caplog.set_level(logging.DEBUG)
    _, _, reply_status = mock_agent
    reply_status[:] = [200, 401]

    r = ask_agent(make_client, key)

    assert r.status_code == 401
    assert key not in r.text
    assert key not in caplog.text
    for record in caplog.records:
        assert key not in (record.exc_text or "")
