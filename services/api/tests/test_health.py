def test_healthz(make_client):
    r = make_client().get("/healthz")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_default_mode_is_replay(monkeypatch, make_client):
    monkeypatch.delenv("AI_MODE", raising=False)
    from app.config import Settings

    assert Settings(_env_file=None).ai_mode == "replay"
    assert make_client().get("/v1/ai/mode").json() == {"mode": "replay"}
