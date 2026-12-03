import hashlib
import json
from datetime import date

import httpx
import pytest

from aco import check, download
from aco.sources import Source, load_sources

BODY = b"ACO_ID,N_AB\nA1001,10\n"
SHA = hashlib.sha256(BODY).hexdigest()
URL = "https://data.cms.gov/files/a.csv"


def make_source(**kw):
    base = {"id": "results_2025", "kind": "results", "url": URL, "filename": "results_2025.csv"}
    return Source(**(base | kw))


def client(handler):
    return httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)


def serve(body=BODY, status=200):
    return client(lambda request: httpx.Response(status, content=body))


@pytest.fixture
def paths(tmp_path):
    return tmp_path / "raw", tmp_path / "sources.lock.json"


def pin(lock, sha=SHA):
    lock.write_text(json.dumps({"results_2025": {"url": URL, "sha256": sha, "bytes": len(BODY)}}))


def run(paths, http, accept=False, source=None):
    raw, lock = paths
    return download.sync([source or make_source()], raw, lock, http, accept_update=accept)


def test_unpinned_file_fails_and_writes_nothing(paths):
    with pytest.raises(download.PinError, match="not pinned"):
        run(paths, serve())
    assert not (paths[0] / "results_2025.csv").exists()


def test_accept_update_pins_hash_size_and_date(paths):
    run(paths, serve(), accept=True)
    entry = json.loads(paths[1].read_text())["results_2025"]
    assert (entry["sha256"], entry["bytes"], entry["url"]) == (SHA, len(BODY), URL)
    assert entry["retrieved"] == date.today().isoformat()
    assert (paths[0] / "results_2025.csv").read_bytes() == BODY


def test_matching_pin_downloads(paths):
    pin(paths[1])
    run(paths, serve())
    assert (paths[0] / "results_2025.csv").read_bytes() == BODY


def test_changed_file_fails_and_keeps_existing_copy(paths):
    pin(paths[1])
    run(paths, serve())
    (paths[0] / "results_2025.csv").write_bytes(b"corrupt local copy")
    with pytest.raises(download.PinError, match="changed"):
        run(paths, serve(b"restated"))
    assert (paths[0] / "results_2025.csv").read_bytes() == b"corrupt local copy"
    assert json.loads(paths[1].read_text())["results_2025"]["sha256"] == SHA


def test_accepted_restatement_keeps_old_hash_in_history(paths):
    # CMS reissues files: PY2024 was revised 2026-07-17 (docs/data/aco-sources.md).
    pin(paths[1])
    run(paths, serve(b"restated"), accept=True)
    entry = json.loads(paths[1].read_text())["results_2025"]
    assert entry["sha256"] == hashlib.sha256(b"restated").hexdigest()
    assert [h["sha256"] for h in entry["history"]] == [SHA]


def test_accept_update_is_a_noop_when_unchanged(paths):
    pin(paths[1])
    before = paths[1].read_text()
    run(paths, serve(), accept=True)
    assert paths[1].read_text() == before


def test_verified_local_copy_is_not_refetched(paths):
    pin(paths[1])
    run(paths, serve())

    def boom(request):
        raise AssertionError("should not fetch")

    run(paths, client(boom))


def test_url_change_without_repin_fails(paths):
    pin(paths[1])
    with pytest.raises(download.PinError, match="URL"):
        run(paths, serve(), source=make_source(url="https://data.cms.gov/files/b.csv"))


@pytest.mark.parametrize("url", ["http://data.cms.gov/a.csv", "https://example.com/a.csv"])
def test_only_https_cms_hosts(paths, url):
    with pytest.raises(download.PinError, match="host"):
        run(paths, serve(), accept=True, source=make_source(url=url))


def test_redirect_off_cms_is_refused_before_it_is_followed(paths):
    seen = []

    def handler(request):
        seen.append(request.url.host)
        return httpx.Response(302, headers={"location": "https://example.com/a.csv"})

    with pytest.raises(download.PinError, match="host"):
        run(paths, client(handler), accept=True)
    assert seen == ["data.cms.gov"]


def test_http_error_fails(paths):
    with pytest.raises(httpx.HTTPStatusError):
        run(paths, serve(status=404), accept=True)


def test_html_error_page_is_not_pinned(paths):
    # data.cms.gov answers 200 with an HTML shell for unknown paths.
    with pytest.raises(download.PinError, match="HTML"):
        run(paths, serve(b"<!DOCTYPE html><html></html>"), accept=True)
    assert not paths[1].exists()


def test_oversize_file_is_refused(paths, monkeypatch):
    monkeypatch.setattr(download, "MAX_BYTES", 5)
    with pytest.raises(download.PinError, match="too large"):
        run(paths, serve(), accept=True)


def test_partial_failure_keeps_earlier_pins(paths):
    raw, lock = paths
    sources = [make_source(), make_source(id="bad", url="https://example.com/x", filename="x.csv")]
    with pytest.raises(download.PinError):
        download.sync(sources, raw, lock, serve(), accept_update=True)
    assert "results_2025" in json.loads(lock.read_text())


# --- committed sources ---


def test_results_sources_cover_every_published_period():
    got = {s.period for s in load_sources() if s.kind == "results"}
    years = {str(y) for y in range(2013, 2026)}
    assert got == years | {"2019A"}  # CMS splits PY2019 in two


def test_one_source_can_allow_a_bigger_file(paths, monkeypatch):
    # The county rates file is 58 MB; every other file keeps the lower limit.
    monkeypatch.setattr(download, "MAX_BYTES", 5)
    run(paths, serve(), accept=True, source=make_source(max_bytes=1_000))
    assert (paths[0] / "results_2025.csv").read_bytes() == BODY
    with pytest.raises(download.PinError, match="too large"):
        run(paths, serve(), accept=True, source=make_source(max_bytes=6))


def test_only_the_county_rates_file_raises_the_limit():
    assert [s.id for s in load_sources() if s.max_bytes] == ["county_rates"]


def test_county_files_cover_the_market_years():
    sources = load_sources()
    assert [s.period for s in sources if s.kind == "aco_county"] == ["2022", "2023", "2024"]
    assert [s.kind for s in sources].count("county_rates") == 1


def test_sources_have_unique_ids_filenames_and_urls():
    sources = load_sources()
    for field in ("id", "filename", "url"):
        values = [getattr(s, field) for s in sources]
        assert len(values) == len(set(values)), field


def test_crosswalk_and_rosters_are_present():
    kinds = [s.kind for s in load_sources()]
    assert kinds.count("crosswalk") == 1
    assert "roster" in kinds


def test_every_source_is_pinned():
    lock = json.loads(download.LOCK.read_text())
    assert {s.id: s.url for s in load_sources()} == {k: v["url"] for k, v in lock.items()}
    assert all(len(v["sha256"]) == 64 for v in lock.values())


# --- catalog drift ---


def catalog(*items):
    return {
        "dataset": [
            {"title": t, "distribution": [{"downloadURL": u}] if u else [{}]} for t, u in items
        ]
    }


RESULTS = "Performance Year Financial and Quality Results : "


def test_check_is_quiet_when_catalog_matches():
    assert check.drift(catalog((RESULTS + "2025-01-01", URL)), [make_source()]) == []


def test_check_reports_new_and_vanished_urls():
    new = "https://data.cms.gov/files/new.csv"
    out = check.drift(catalog((RESULTS + "2025-01-01", new)), [make_source()])
    assert any("not in sources.toml" in m and new in m for m in out)
    assert any("no longer in catalog" in m and URL in m for m in out)


def test_check_ignores_other_datasets_and_the_crosswalk():
    other = ("ACO REACH Financial and Quality Results : 2024", "https://data.cms.gov/reach.csv")
    cw = make_source(id="cw", kind="crosswalk", url="https://www.cms.gov/x.xlsx", filename="x")
    cat = catalog((RESULTS + "2025", URL), other)
    assert check.drift(cat, [make_source(), cw]) == []


def test_check_fails_loudly_if_catalog_has_no_tracked_dataset():
    with pytest.raises(ValueError, match="catalog"):
        check.drift({"dataset": []}, [make_source()])


COUNTY = "Number of Accountable Care Organization Assigned Beneficiaries by County : "


def test_drift_ignores_county_files_before_the_market_years():
    # Only PY2022 and later are used; the catalog goes back to 2016.
    src = make_source(id="aco_county_2024", kind="aco_county")
    cat = catalog((COUNTY + "2024-12-01", URL), (COUNTY + "2021-01-31", URL + "old"))
    assert check.drift(cat, [src]) == []


def test_drift_reports_a_new_county_year():
    src = make_source(id="aco_county_2024", kind="aco_county")
    cat = catalog((COUNTY + "2024-12-01", URL), (COUNTY + "2025-12-01", URL + "new"))
    assert len(check.drift(cat, [src])) == 1
