"""Fetch pinned nflverse files. A file that differs from its pin fails the run.

uv run python -m nfl.download                              # verify and fetch
uv run python -m nfl.download --repin pbp_2026 --repin games  # re-pin these, on purpose

Re-pinning always names the files, so a weekly 2026 refresh can't also change an old season.
"""

import argparse
import hashlib
import json
import os
import sys
from datetime import date
from pathlib import Path

import httpx

from nfl.sources import Source, load_sources

HERE = Path(__file__).parent
RAW = HERE / "data" / "raw"
LOCK = HERE / "sources.lock.json"
# GitHub serves release files from its own storage hosts.
HOSTS = {
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
}
MAX_BYTES = 50_000_000
MAX_REDIRECTS = 5
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; public-data-pipeline)"}


class PinError(Exception):
    pass


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_atomic(path: Path, data: bytes) -> None:
    """Write then rename, so an interrupted run never leaves a partial file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".part")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def fetch(url: str, http: httpx.Client) -> bytes:
    target = httpx.URL(url)
    for _ in range(MAX_REDIRECTS + 1):
        # Checked before every hop: redirects are never followed off GitHub.
        if target.scheme != "https" or target.host not in HOSTS:
            raise PinError(f"refusing {target.host}: scheme or host is not allowed")
        with http.stream("GET", target, headers=HEADERS, follow_redirects=False) as response:
            if response.has_redirect_location:
                target = target.join(response.headers["location"])
                continue
            response.raise_for_status()
            body = bytearray()
            for chunk in response.iter_bytes():
                body += chunk
                if len(body) > MAX_BYTES:
                    raise PinError(f"{url} is too large (over {MAX_BYTES} bytes)")
        if bytes(body[:200]).lstrip().lower().startswith((b"<!doctype", b"<html")):
            raise PinError(f"{url} returned an HTML page, not a data file")
        return bytes(body)
    raise PinError(f"{url} redirected too many times")


def _sync_one(source: Source, raw: Path, lock: dict, http: httpx.Client, repin: bool) -> str:
    path = raw / source.filename
    pin = lock.get(source.id)
    if not repin:
        if pin is None:
            raise PinError(f"{source.id} is not pinned; run with --repin {source.id}")
        if pin["url"] != source.url:
            raise PinError(f"{source.id}: URL differs from its pin; use --repin {source.id}")
        if path.exists() and sha256(path.read_bytes()) == pin["sha256"]:
            return "ok"

    body = fetch(source.url, http)
    sha = sha256(body)
    if pin and not repin and sha != pin["sha256"]:
        raise PinError(
            f"{source.id} changed at nflverse: pinned {pin['sha256']}, got {sha}. "
            f"To take the new file, use --repin {source.id}"
        )
    write_atomic(path, body)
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
    repin: frozenset[str] | set[str] = frozenset(),
) -> dict[str, str]:
    """Fetch every source, re-pinning only the ids named in `repin`."""
    unknown = set(repin) - {s.id for s in sources}
    if unknown:
        raise PinError(f"unknown source ids: {', '.join(sorted(unknown))}")
    lock = json.loads(lock_path.read_text()) if lock_path.exists() else {}
    results = {}
    # Named files first: a stale pin elsewhere shouldn't block the re-pin that was asked for.
    for source in sorted(sources, key=lambda s: s.id not in repin):
        status = _sync_one(source, raw, lock, http, source.id in repin)
        if status == "pinned":
            text = json.dumps(lock, indent=2, sort_keys=True) + "\n"
            write_atomic(lock_path, text.encode())
        results[source.id] = status
    return results


def verify_inputs(raw: Path, lock_path: Path = LOCK) -> dict[str, str]:
    """Hashes of the local files, or an error if any is missing or differs from its pin."""
    lock = json.loads(lock_path.read_text())
    hashes = {}
    for source in load_sources():
        path = raw / source.filename
        if not path.exists():
            raise PinError(f"{path.name} is missing; run python -m nfl.download")
        hashes[source.id] = sha256(path.read_bytes())
        if source.id not in lock or hashes[source.id] != lock[source.id]["sha256"]:
            raise PinError(f"{path.name} differs from its pin; run python -m nfl.download")
    return hashes


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--repin", action="append", default=[], metavar="ID")
    args = parser.parse_args()
    try:
        with httpx.Client(timeout=120) as http:
            results = sync(load_sources(), RAW, LOCK, http, set(args.repin))
    except (PinError, httpx.HTTPError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    for source_id, status in results.items():
        print(f"{status:8} {source_id}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
