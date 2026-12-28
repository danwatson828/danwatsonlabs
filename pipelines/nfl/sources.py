"""The nflverse files the pipeline uses."""

import tomllib
from dataclasses import dataclass
from pathlib import Path

SOURCES = Path(__file__).with_name("sources.toml")


@dataclass(frozen=True)
class Source:
    id: str
    kind: str  # pbp | games
    url: str
    filename: str
    season: int = 0  # 0: covers every season
    in_progress: bool = False


def load_sources(path: Path = SOURCES) -> list[Source]:
    return [Source(**s) for s in tomllib.loads(path.read_text())["source"]]
