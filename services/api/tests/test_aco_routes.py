"""The ask endpoints. Recordings here are built in code and kept in a temp folder."""

import asyncio
import json

import pytest

from app.aco import agent, recordings
from app.ai.providers import USER_KEY_HEADER, ByokProvider
from tests.fake_model import FakeModel, answers, asks

RATE = ("lookup", {"aco_id": "A1001", "field": "savings_rate", "period": "2025"})
ANSWER = answers(
    "A1001's savings rate was 4.85% in PY2025.", ((0.0485, "results_2025.csv", 2025, "Sav_rate"),)
)


@pytest.fixture
def recorded(tmp_path, monkeypatch):
    """One made-up recording. The real folder is never written to."""
    monkeypatch.setattr(recordings, "DIR", tmp_path)
    recordings.load.cache_clear()
    out = asyncio.run(agent.run("What was the savings rate?", FakeModel(asks(RATE), ANSWER)))
    recordings.save(recordings.of("lookup-01", out, "2026-01-01"))
    yield
    recordings.load.cache_clear()


@pytest.fixture
def empty(tmp_path, monkeypatch):
    monkeypatch.setattr(recordings, "DIR", tmp_path)
    recordings.load.cache_clear()
    yield
    recordings.load.cache_clear()


@pytest.fixture
def no_live_calls(monkeypatch):
    def fail(self):
        raise AssertionError("a live call was made")

    monkeypatch.setattr(ByokProvider, "session", fail)


def test_recorded_answers_need_no_key_in_any_mode(make_client, recorded, no_live_calls):
    for mode in ("replay", "byok", "hosted"):
        client = make_client(ai_mode=mode)
        listed = client.get("/v1/aco/questions").json()
        assert listed["live"] is (mode == "byok")
        assert listed["questions"] == [
            {
                "id": "lookup-01",
                "type": "lookup",
                "question": "What was the savings rate for A1001 in PY2025?",
            }
        ]
        assert client.get("/v1/aco/questions/lookup-01").status_code == 200


def test_replay_is_the_default(make_client, empty):
    r = make_client().get("/v1/aco/questions").json()
    assert r["live"] is False
    assert r["questions"] == []
    assert r["max_calls"] == agent.MAX_CALLS


def test_a_recorded_answer_carries_what_a_reader_needs(make_client, recorded):
    r = make_client().get("/v1/aco/questions/lookup-01").json()
    assert r["text"] == "A1001's savings rate was 4.85% in PY2025."
    assert r["refused"] is None
    (n,) = r["numbers"]
    assert (n["label"], n["file"], n["performance_year"], n["column"]) == (
        "Savings rate", "results_2025.csv", 2025, "Sav_rate",
    )  # fmt: skip
    assert r["steps"][0]["name"] == "lookup"
    assert r["steps"][0]["result"]["value"] == 0.0485
    assert r["recorded_at"] == "2026-01-01"
    assert r["models"] == ["claude-opus-5-5"]
    assert set(r["checks"]) == {
        "numbers", "citations", "refusal", "invented", "caveats", "tools",
    }  # fmt: skip


def test_caveats_come_back_as_words(make_client, tmp_path, monkeypatch):
    monkeypatch.setattr(recordings, "DIR", tmp_path)
    recordings.load.cache_clear()
    spend = ("lookup", {"aco_id": "A1001", "field": "spend_inpatient", "period": "2023"})
    model = FakeModel(asks(spend), answers("CMS published it."))
    out = asyncio.run(agent.run("What was inpatient spend?", model))
    recordings.save(recordings.of("lookup-08", out, "2026-01-01"))
    (caveat,) = make_client().get("/v1/aco/questions/lookup-08").json()["caveats"]
    recordings.load.cache_clear()
    assert caveat["id"] == "covid_2023"
    assert "COVID" in caveat["text"]


@pytest.mark.parametrize("bad", ["nope", "..%2Fdemo", "..%2F..%2Fconfig"])
def test_an_unknown_recording_is_404(make_client, recorded, bad):
    assert make_client().get(f"/v1/aco/questions/{bad}").status_code == 404


def test_live_questions_are_off_in_replay_even_with_a_key(make_client, no_live_calls):
    r = make_client(ai_mode="replay").post(
        "/v1/aco/ask", json={"question": "Any question?"}, headers={USER_KEY_HEADER: "sk-ant-x"}
    )
    assert r.status_code == 409


def test_live_questions_need_a_key(make_client):
    r = make_client(ai_mode="byok").post("/v1/aco/ask", json={"question": "Any question?"})
    assert r.status_code == 401


def test_hosted_is_not_enabled(make_client):
    r = make_client(ai_mode="hosted").post("/v1/aco/ask", json={"question": "Any question?"})
    assert r.status_code == 501


@pytest.mark.parametrize("bad", ["", "  ", "x" * 501])
def test_questions_have_a_length(make_client, bad):
    r = make_client(ai_mode="byok").post(
        "/v1/aco/ask", json={"question": bad}, headers={USER_KEY_HEADER: "k"}
    )
    assert r.status_code == 422


def test_a_live_answer_has_the_same_shape_as_a_recorded_one(make_client, recorded, monkeypatch):
    from contextlib import asynccontextmanager

    @asynccontextmanager
    async def session(self):
        yield FakeModel(asks(RATE), ANSWER)

    monkeypatch.setattr(ByokProvider, "session", session)
    client = make_client(ai_mode="byok")
    live = client.post(
        "/v1/aco/ask", json={"question": "Savings rate?"}, headers={USER_KEY_HEADER: "k"}
    ).json()
    kept = client.get("/v1/aco/questions/lookup-01").json()
    assert set(live) == set(kept)
    assert live["numbers"] == kept["numbers"]
    assert live["recorded_at"] is live["checks"] is live["id"] is None


def test_saved_recordings_are_stable_json(recorded):
    text = (recordings.DIR / "lookup-01.json").read_text()
    assert json.loads(text)["contract"] == agent.contract()
    recordings.save(recordings.load()["lookup-01"])
    assert (recordings.DIR / "lookup-01.json").read_text() == text
