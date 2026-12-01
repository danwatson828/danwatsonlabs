import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.main import app


@pytest.fixture
def make_client():
    def _make(**settings_overrides) -> TestClient:
        app.dependency_overrides[get_settings] = lambda: Settings(**settings_overrides)
        return TestClient(app)

    yield _make
    app.dependency_overrides.clear()
