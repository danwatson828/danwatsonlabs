"""The recorder against a scripted model. It writes to a temp folder here and spends nothing."""

import asyncio
import json

import pytest

from app.aco import agent, engine, record, recordings
from app.ai.providers import ProviderError
from app.config import Settings
from tests.fake_model import FakeModel, answers, asks

RATE = ("lookup", {"aco_id": "A1001", "field": "savings_rate", "period": "2025"})
RIGHT = answers(
    "A1001's savings rate was 4.85% in PY2025.", ((0.0485, "results_2025.csv", 2025, "Sav_rate"),)
)
NOT_ALLOWED = answers("It was 37%.")


@pytest.fixture(autouse=True)
def temp(tmp_path, monkeypatch):
    monkeypatch.setattr(recordings, "DIR", tmp_path / "runs")
    monkeypatch.setattr(record, "RESULTS", tmp_path / "results.json")
    monkeypatch.setattr(record, "SCENARIOS", tmp_path / "scenarios.json")
    record.SCENARIOS.write_text("{}\n")
    recordings.load.cache_clear()
    yield
    recordings.load.cache_clear()


def go(ids, *replies, again=False):
    model = FakeModel(*replies)
    asyncio.run(record.record(ids, model, again=again))
    return model, json.loads(record.RESULTS.read_text())


def test_a_run_is_kept_with_its_grade():
    _, results = go(["lookup-01"], asks(RATE), RIGHT)
    kept = recordings.load()["lookup-01"]
    assert all(kept.checks.values())
    assert results["graded"] == 1
    assert results["of"] == 75
    assert results["passed"] is False, "one question can't pass the set"
    assert results["contract"] == agent.contract()


def test_a_wrong_answer_is_kept_too():
    """Scores come from every first try, not the good ones."""
    other = ("lookup", {"aco_id": "A1001", "field": "savings_rate", "period": "2024"})
    from app.aco import tools

    value = tools.call(*other)["value"]
    wrong = answers(f"{value:.2%} in PY2024.", ((value, "results_2024.csv", 2024, "Sav_rate"),))
    _, results = go(["lookup-01"], asks(other), wrong)
    assert recordings.load()["lookup-01"].checks["numbers"] is False
    assert "numbers" in results["failures"]["lookup-01"]


def test_a_withheld_answer_counts_against_it():
    _, results = go(["lookup-01"], asks(RATE), NOT_ALLOWED, NOT_ALLOWED)
    assert "lookup-01" not in recordings.load()
    assert "isn't shown" in results["errors"]["lookup-01"]


def test_nothing_is_tried_twice_unless_asked():
    go(["lookup-01"], asks(RATE), RIGHT)
    model, _ = go(["lookup-01"])
    assert model.requests == []
    model, _ = go(["lookup-01"], asks(RATE), RIGHT, again=True)
    assert len(model.requests) == 2


def test_a_withheld_answer_is_not_retried_until_it_passes():
    go(["lookup-01"], asks(RATE), NOT_ALLOWED, NOT_ALLOWED)
    model, results = go(["lookup-01"])
    assert model.requests == []
    assert "lookup-01" in results["errors"]


def test_a_run_under_an_old_prompt_is_made_again(monkeypatch):
    go(["lookup-01"], asks(RATE), RIGHT)
    monkeypatch.setattr(agent, "SYSTEM", agent.SYSTEM + " ")
    model, _ = go(["lookup-01"], asks(RATE), RIGHT)
    assert len(model.requests) == 2


@pytest.mark.parametrize("status", [401, 403])
def test_a_rejected_key_stops_everything(status):
    async def reject(**_):
        raise ProviderError(status, "no")

    with pytest.raises(ProviderError):
        asyncio.run(record.record(["lookup-01", "lookup-02"], reject))
    assert not record.RESULTS.exists()


def test_an_outage_is_not_the_models_fault():
    async def down(**_):
        raise ProviderError(502, "Could not reach the Anthropic API.")

    asyncio.run(record.record(["lookup-01"], down))
    results = json.loads(record.RESULTS.read_text())
    assert results["errors"] == {}
    assert results["graded"] == 0


def test_engine_replies_are_kept_for_the_tests_to_replay():
    args = {"aco_id": "A1001", "period": "2025", "admissions": -0.1}
    before = engine.fetch
    go(["scenario-01"], asks(("scenario", args)), answers("The engine's answer is beside this."),
       answers("The engine's answer is beside this."))  # fmt: skip
    kept = json.loads(record.SCENARIOS.read_text())
    assert list(kept) == ["aco=A1001&admissions=-0.1&year=2025"]
    assert engine.fetch is before


def test_an_engine_outage_is_not_kept_or_counted(monkeypatch):
    def down(query):
        raise engine.httpx2.ConnectError("down")

    monkeypatch.setattr(engine, "fetch", down)
    args = {"aco_id": "A1001", "period": "2025", "admissions": -0.1}
    _, results = go(["scenario-01"], asks(("scenario", args)), answers("It's unavailable."))
    assert "scenario-01" not in recordings.load()
    assert results["errors"] == {}


def test_a_withheld_second_try_replaces_a_kept_first_one():
    go(["lookup-01"], asks(RATE), RIGHT)
    _, results = go(["lookup-01"], asks(RATE), NOT_ALLOWED, NOT_ALLOWED, again=True)
    assert "lookup-01" not in recordings.load()
    assert results["graded"] == 0


def test_an_unknown_question_is_refused_before_any_call():
    model = FakeModel()
    with pytest.raises(SystemExit):
        asyncio.run(record.record(["nope"], model))
    assert model.requests == []


@pytest.mark.parametrize("key", [None, ""])
def test_it_will_not_start_without_a_key(monkeypatch, key):
    settings = Settings(_env_file=None, anthropic_api_key=key)
    monkeypatch.setattr(record, "Settings", lambda: settings)
    with pytest.raises(SystemExit):
        record.main(["--all"])


def test_a_rejected_key_is_not_printed(monkeypatch, capsys):
    key = "sk-ant-FAKE-recorder-key"
    settings = Settings(_env_file=None, anthropic_api_key=key)
    monkeypatch.setattr(record, "Settings", lambda: settings)

    async def reject(ids, send, again=False):
        raise ProviderError(401, "Anthropic rejected the provided key.")

    monkeypatch.setattr(record, "record", reject)
    with pytest.raises(SystemExit) as e:
        record.main(["lookup-01"])
    said = capsys.readouterr()
    assert key not in str(e.value) + said.out + said.err
