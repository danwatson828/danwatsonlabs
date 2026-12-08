"""The NBA data files the app reads (data/nba), loaded into the shapes the bake-off needs."""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2] / "data" / "nba"

RATE_STATS = [
    "pts",
    "reb",
    "oreb",
    "dreb",
    "ast",
    "stl",
    "blk",
    "tov",
    "pf",
    "fg3m",
    "fga",
    "fta",
    "fgm",
    "ftm",
]
#: Short seasons the app leaves out of season fits: 2011-12 was 66 games after the lockout,
#: 2019-20 stopped for COVID-19 and 2020-21 was 72 games.
SHORT = {2011, 2019, 2020}
#: First season of the roster-years fit (the app's HISTORY_FROM in experience.ts): draft records
#: start in 2003, so years in the league are exact for most rotations only from about 2013.
YEARS_FROM = 2013


def game_score(d) -> np.ndarray | float:
    """Hollinger's Game Score on per-game (or per-minute, or total) box-score columns."""
    return (
        d["pts"]
        + 0.4 * d["fgm"]
        - 0.7 * d["fga"]
        - 0.4 * (d["fta"] - d["ftm"])
        + 0.7 * d["oreb"]
        + 0.3 * d["dreb"]
        + d["stl"]
        + 0.7 * d["ast"]
        + 0.7 * d["blk"]
        - 0.4 * d["pf"]
        - d["tov"]
    )


def _load(name: str) -> dict:
    return json.loads((ROOT / name).read_text())


@cache
def source(name: str) -> dict:
    """The source block of a data file: name, url, as-of date."""
    d = _load(name)
    return {k: d.get(k) for k in ("source", "sourceUrl", "asOf", "exportedAt")}


@cache
def player_lines() -> pd.DataFrame:
    """One row per player and season (2013 is 2013-14), totals as the source gives them."""
    rows = []
    for p in _load("player_seasons.json")["players"]:
        for s in p["seasons"]:
            rows.append(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "position": p.get("position") or "",
                    "season": s["season"],
                    "team": s.get("team"),
                    "teams": s.get("teams", 1),
                    "gp": s["gp"],
                    "min": s["min"],
                    **{k: s[k] for k in RATE_STATS},
                }
            )
    return pd.DataFrame(rows)


@cache
def drafted() -> dict[int, tuple[int, int]]:
    """Draft year and pick by player id (drafts from 2003)."""
    out: dict[int, tuple[int, int]] = {}
    for p in _load("draft_history.json")["picks"]:
        if p.get("id"):
            out[p["id"]] = (p["year"], p["pick"])
    return out


@cache
def team_seasons() -> pd.DataFrame:
    return pd.DataFrame(_load("team_seasons.json")["teams"])


@cache
def games() -> dict[int, list[tuple[str, str, str, int, int]]]:
    """Every regular-season game by season: (date, home, away, home score, away score)."""
    return {int(s): [tuple(g) for g in gs] for s, gs in _load("games.json")["seasons"].items()}


def years_in(season: int, draft_year: int | None, first_seen: int | None, start: int = 2013) -> int:
    """Years in the league: since the draft, else since first seen; a veteran already there when
    the data starts counts as 10. Capped 0-10 (same rule as player-model's yearsIn)."""
    if draft_year is not None:
        y = season - draft_year
    elif first_seen is not None and first_seen > start:
        y = season - first_seen
    else:
        y = 10
    return max(0, min(10, y))
