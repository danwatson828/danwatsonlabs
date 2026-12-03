"""The committed CMS dataset, read once and never written. Public, aggregate files only."""

import json
from functools import cache
from pathlib import Path

# The repo's data/aco/json, or the same folder copied beside the app in a container (ADR-004).
_PATHS = [p / "data" / "aco" / "json" for p in Path(__file__).resolve().parents]
DATA_DIR = next((p for p in _PATHS if p.is_dir()), _PATHS[0])


@cache
def _file(name: str) -> dict | list:
    return json.loads((DATA_DIR / f"{name}.json").read_text())


@cache
def periods() -> tuple[str, ...]:
    """In order. PY2019 has two files: 2019, and 2019A for agreements from July 2019."""
    return tuple(sorted(_file("fields")))


@cache
def rows(period: str) -> dict[str, dict]:
    """One row per ACO. A column CMS left out of the file is absent, not null."""
    columns = _file(period)
    names = list(columns)
    return {
        values[0]: dict(zip(names, values, strict=True))
        for values in zip(*columns.values(), strict=True)
    }


def column(period: str, field: str) -> str | None:
    """The CMS column behind a field, or None if that file doesn't have it."""
    return _file("fields")[period].get(field)


@cache
def _reasons(period: str) -> dict[tuple[str, str], str]:
    return {
        (aco, field): reason
        for field, by_reason in _file("missing").get(period, {}).items()
        for reason, ids in by_reason.items()
        for aco in ids
    }


def reason(period: str, aco_id: str, field: str) -> str:
    return _reasons(period).get((aco_id, field), "not_published")


def acos() -> list[dict]:
    return _file("acos")
