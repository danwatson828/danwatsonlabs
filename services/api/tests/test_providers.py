def test_replay_serves_recorded_run(make_client):
    r = make_client(ai_mode="replay").post("/v1/ai/complete", json={"run_id": "demo"})
    assert r.status_code == 200
    assert r.json()["mode"] == "replay"
    assert "replayed" in r.json()["text"]


def test_replay_unknown_run_is_404(make_client):
    r = make_client(ai_mode="replay").post("/v1/ai/complete", json={"run_id": "nope"})
    assert r.status_code == 404


def test_replay_rejects_path_traversal(make_client):
    r = make_client(ai_mode="replay").post("/v1/ai/complete", json={"run_id": "../config"})
    assert r.status_code == 422


def test_byok_requires_header(make_client):
    r = make_client(ai_mode="byok").post("/v1/ai/complete", json={"prompt": "hi"})
    assert r.status_code == 401


def test_hosted_not_enabled_yet(make_client):
    r = make_client(ai_mode="hosted").post("/v1/ai/complete", json={"prompt": "hi"})
    assert r.status_code == 501
