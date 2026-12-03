import json
from pathlib import Path

import httpx2
import pytest
from fastapi.testclient import TestClient

from app.aco import engine
from app.config import Settings, get_settings
from app.main import app

SCENARIOS = Path(__file__).parents[3] / "docs" / "evals" / "aco-qa" / "scenarios.json"


@pytest.fixture(autouse=True)
def recorded_engine(monkeypatch):
    """Engine results kept current by apps/aco/lib/scenario.test.ts. No test uses the network."""
    recorded = json.loads(SCENARIOS.read_text())

    def fetch(query: str) -> tuple[int, object]:
        if query not in recorded:
            raise httpx2.ConnectError(f"not recorded: {query}")
        reply = recorded[query]
        return (422 if "error" in reply else 200), reply

    monkeypatch.setattr(engine, "fetch", fetch)


@pytest.fixture
def make_client():
    def _make(**settings_overrides) -> TestClient:
        app.dependency_overrides[get_settings] = lambda: Settings(**settings_overrides)
        return TestClient(app)

    yield _make
    app.dependency_overrides.clear()
