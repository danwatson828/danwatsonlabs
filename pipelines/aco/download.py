"""Fetch pinned CMS files. A file that differs from its pin fails the run.

uv run python -m aco.download                  # verify and fetch
uv run python -m aco.download --accept-update  # re-pin on purpose
"""

import argparse
import hashlib
import json
import os
import sys
from datetime import date
from pathlib import Path

import httpx

from aco.sources import Source, load_sources

HERE = Path(__file__).parent
RAW = HERE / "data" / "raw"
LOCK = HERE / "sources.lock.json"
HOSTS = {"data.cms.gov", "www.cms.gov"}
MAX_BYTES = 50_000_000
MAX_REDIRECTS = 5
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; public-data-pipeline)"}


class PinError(Exception):
    pass


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _write(path: Path, data: bytes) -> None:
    """Write then rename, so an interrupted run never leaves a partial file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".part")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def fetch(url: str, http: httpx.Client, max_bytes: int = 0) -> bytes:
    limit = max_bytes or MAX_BYTES
    target = httpx.URL(url)
    for _ in range(MAX_REDIRECTS + 1):
        # Checked before every hop: redirects are never followed off CMS.
        if target.scheme != "https" or target.host not in HOSTS:
            raise PinError(f"refusing {target}: scheme or host is not allowed")
        with http.stream("GET", target, headers=HEADERS, follow_redirects=False) as response:
            if response.has_redirect_location:
                target = target.join(response.headers["location"])
                continue
            response.raise_for_status()
            body = bytearray()
            for chunk in response.iter_bytes():
                body += chunk
                if len(body) > limit:
                    raise PinError(f"{url} is too large (over {limit} bytes)")
        if bytes(body[:200]).lstrip().lower().startswith((b"<!doctype", b"<html")):
            raise PinError(f"{url} returned an HTML page, not a data file")
        return bytes(body)
    raise PinError(f"{url} redirected too many times")


def _sync_one(
    source: Source, raw: Path, lock: dict, http: httpx.Client, accept_update: bool
) -> str:
    path = raw / source.filename
    pin = lock.get(source.id)
    if not accept_update:
        if pin is None:
            raise PinError(f"{source.id} is not pinned; run with --accept-update")
        if pin["url"] != source.url:
            raise PinError(f"{source.id}: URL differs from its pin; run with --accept-update")
        if path.exists() and _sha(path.read_bytes()) == pin["sha256"]:
            return "ok"

    body = fetch(source.url, http, source.max_bytes)
    sha = _sha(body)
    if pin and not accept_update and sha != pin["sha256"]:
        raise PinError(f"{source.id} changed at CMS: pinned {pin['sha256']}, got {sha}")

    _write(path, body)
    if pin and (pin["sha256"], pin["url"]) == (sha, source.url):
        return "fetched"
    entry = {
        "url": source.url,
        "sha256": sha,
        "bytes": len(body),
        "retrieved": date.today().isoformat(),
    }
    if pin:
        old = {k: v for k, v in pin.items() if k != "history"}
        entry["history"] = [*pin.get("history", []), old]
    lock[source.id] = entry
    return "pinned"


def sync(
    sources: list[Source],
    raw: Path,
    lock_path: Path,
    http: httpx.Client,
    accept_update: bool = False,
) -> dict[str, str]:
    lock = json.loads(lock_path.read_text()) if lock_path.exists() else {}
    results = {}
    for source in sources:
        status = _sync_one(source, raw, lock, http, accept_update)
        if status == "pinned":
            _write(lock_path, (json.dumps(lock, indent=2, sort_keys=True) + "\n").encode())
        results[source.id] = status
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--accept-update", action="store_true", help="re-pin changed files")
    parser.add_argument("--only", action="append", help="limit to these source ids")
    args = parser.parse_args()
    sources = load_sources()
    if args.only:
        unknown = set(args.only) - {s.id for s in sources}
        if unknown:
            parser.error(f"unknown source ids: {', '.join(sorted(unknown))}")
        sources = [s for s in sources if s.id in args.only]
    try:
        with httpx.Client(timeout=60) as http:
            results = sync(sources, RAW, LOCK, http, args.accept_update)
    except (PinError, httpx.HTTPError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    for source_id, status in results.items():
        print(f"{status:8} {source_id}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
