"""Report CMS catalog changes: new or replaced files. Changes nothing.

uv run python -m aco.check   # exits 1 when the catalog and sources.toml differ
"""

import sys

import httpx

from aco.download import HEADERS
from aco.sources import Source, load_sources

CATALOG = "https://data.cms.gov/data.json"
TRACKED = {
    "Performance Year Financial and Quality Results : ": "results",
    "Accountable Care Organizations : ": "roster",
    "Number of Accountable Care Organization Assigned Beneficiaries by County : ": "aco_county",
    "Medicare Geographic Variation - by National, State & County : ": "county_rates",
}
SINCE = {"aco_county": "2022"}  # the catalog goes back further than the pipeline does


def _used(title: str) -> bool:
    for prefix, kind in TRACKED.items():
        if title.startswith(prefix):
            return title.removeprefix(prefix) >= SINCE.get(kind, "")
    return False


def drift(catalog: dict, sources: list[Source]) -> list[str]:
    live: dict[str, str] = {}
    for dataset in catalog["dataset"]:
        if _used(dataset["title"]):
            for dist in dataset.get("distribution", []):
                if dist.get("downloadURL"):
                    live[dist["downloadURL"]] = dataset["title"]
    if not live:
        raise ValueError("no tracked dataset in the CMS catalog; its titles may have changed")

    pinned = {s.url: s.id for s in sources if s.kind in TRACKED.values()}
    new = [f"not in sources.toml: {t} {u}" for u, t in live.items() if u not in pinned]
    gone = [f"no longer in catalog: {i} {u}" for u, i in pinned.items() if u not in live]
    return new + gone


def main() -> int:
    try:
        response = httpx.get(CATALOG, headers=HEADERS, timeout=120)
        response.raise_for_status()
        messages = drift(response.json(), load_sources())
    except (httpx.HTTPError, ValueError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    print("\n".join(messages) or "catalog matches sources.toml")
    return 1 if messages else 0


if __name__ == "__main__":
    sys.exit(main())
