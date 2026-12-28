import hashlib
import json

import httpx
import pytest

from nfl import download
from nfl.sources import Source, load_sources

BODY = b"PAR1 made-up bytes"
SHA = hashlib.sha256(BODY).hexdigest()
BASE = "https://github.com/nflverse/nflverse-data/releases/download/pbp/"
OLD = Source("pbp_2025", "pbp", BASE + "old.parquet", "old.parquet", 2025)
NOW = Source("pbp_2026", "pbp", BASE + "now.parquet", "now.parquet", 2026, in_progress=True)


def serve(bodies):
    def handler(request):
        return httpx.Response(200, content=bodies[request.url.path.rsplit("/", 1)[1]])

    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture
def pinned(tmp_path):
    raw, lock = tmp_path / "raw", tmp_path / "lock.json"
    http = serve({"old.parquet": BODY, "now.parquet": BODY})
    download.sync([OLD, NOW], raw, lock, http, {"pbp_2025", "pbp_2026"})
    return raw, lock


def test_unpinned_file_fails(tmp_path):
    with pytest.raises(download.PinError, match="not pinned"):
        download.sync([OLD], tmp_path, tmp_path / "l.json", serve({"old.parquet": BODY}))


def test_new_week_of_2026_fails_until_it_is_repinned_by_name(pinned):
    raw, lock = pinned
    (raw / "now.parquet").unlink()
    http = serve({"old.parquet": BODY, "now.parquet": b"PAR1 week 18"})
    with pytest.raises(download.PinError, match="--repin pbp_2026"):
        download.sync([OLD, NOW], raw, lock, http)
    download.sync([OLD, NOW], raw, lock, http, {"pbp_2026"})
    entry = json.loads(lock.read_text())["pbp_2026"]
    assert entry["sha256"] == hashlib.sha256(b"PAR1 week 18").hexdigest()
    assert [h["sha256"] for h in entry["history"]] == [SHA]


def test_repinning_2026_leaves_other_seasons_pinned(pinned):
    raw, lock = pinned
    (raw / "old.parquet").unlink()
    http = serve({"old.parquet": b"PAR1 rebuilt", "now.parquet": b"PAR1 week 18"})
    with pytest.raises(download.PinError, match="pbp_2025 changed"):
        download.sync([OLD, NOW], raw, lock, http, {"pbp_2026"})
    assert json.loads(lock.read_text())["pbp_2025"]["sha256"] == SHA


def test_unknown_id_is_refused(pinned):
    with pytest.raises(download.PinError, match="unknown"):
        download.sync([OLD, NOW], *pinned, serve({}), {"pbp_1998"})


def test_redirect_off_github_is_refused_before_it_is_followed(tmp_path):
    seen = []

    def handler(request):
        seen.append(request.url.host)
        return httpx.Response(302, headers={"location": "https://example.com/x"})

    http = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(download.PinError, match="host"):
        download.sync([OLD], tmp_path, tmp_path / "l.json", http, {"pbp_2025"})
    assert seen == ["github.com"]


# --- committed sources ---


def test_sources_cover_every_season_and_are_pinned():
    sources = load_sources()
    assert [s.season for s in sources if s.kind == "pbp"] == list(range(1999, 2027))
    assert [s.id for s in sources if s.in_progress] == ["games", "pbp_2026"]
    lock = json.loads(download.LOCK.read_text())
    assert {s.id: s.url for s in sources} == {k: v["url"] for k, v in lock.items()}
    assert all(len(v["sha256"]) == 64 for v in lock.values())
