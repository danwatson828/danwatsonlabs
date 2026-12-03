"""The CMS files the pipeline uses. See docs/data/aco-sources.md."""

import tomllib
from dataclasses import dataclass
from pathlib import Path

SOURCES = Path(__file__).with_name("sources.toml")


@dataclass(frozen=True)
class Source:
    id: str
    kind: str  # results | roster | crosswalk | aco_county | county_rates
    url: str
    filename: str
    period: str = ""  # "2013".."2025", or "2019A" for Jul-Dec 2019
    dictionary_url: str = ""
    max_bytes: int = 0  # 0: the download default


def load_sources(path: Path = SOURCES) -> list[Source]:
    return [Source(**s) for s in tomllib.loads(path.read_text())["source"]]
