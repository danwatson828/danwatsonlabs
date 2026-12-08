"""What each draft slot has produced: every pick from the 2003-2022 drafts, first four seasons.

Source: the NBA Analytics database snapshot (BallDontLie box scores), read-only, as in
stats_export.py. For each draft and slot this writes data/nba/draft_history.json with the player
taken there (if he ever played) and, for each of his first four seasons (the length of a
first-round rookie-scale contract, CBA Art. VIII §1(a)), his regular-season games and Game Score
per game.

A slot with no player in the database is a pick who never played an NBA game: it counts as four
seasons of nothing, so busts aren't dropped. Drafts stop at 2022 so every pick has had four
seasons (2022-23 through 2025-26). Later drafts are listed apart, as `recent`: only who went
where, so the forecast can give a rookie the slot's prior without the curve counting seasons
that haven't happened as zeros.

Run: uv run python -m nba.draft_history_export /path/to/nba_snapshot.duckdb
"""

from __future__ import annotations

import hashlib
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "draft_history.json"
FIRST_DRAFT = 2003
LAST_DRAFT = 2022
YEARS = 4
SOURCE = "BallDontLie API box scores and player draft records, via the NBA Analytics database"

QUERY = f"""
WITH picks AS (
  SELECT player_id, full_name, draft_year, draft_number
  FROM v_players
  WHERE draft_year BETWEEN {FIRST_DRAFT} AND {LAST_DRAFT} AND draft_number BETWEEN 1 AND 60
),
lines AS (
  SELECT t.player_id, t.season, sum(t.games_played) AS g,
         sum(t.pts + 0.4 * t.fgm - 0.7 * t.fga - 0.4 * (t.fta - t.ftm) + 0.7 * t.oreb
             + 0.3 * t.dreb + t.stl + 0.7 * t.ast + 0.7 * t.blk - 0.4 * t.pf - t.turnover) AS gs
  FROM v_player_season_totals t
  WHERE t.game_type = 'regular'
  GROUP BY t.player_id, t.season
)
SELECT p.draft_year, p.draft_number, p.player_id, p.full_name, l.season, l.g, l.gs
FROM picks p LEFT JOIN lines l
  ON l.player_id = p.player_id AND l.season BETWEEN p.draft_year AND p.draft_year + {YEARS - 1}
ORDER BY p.draft_year, p.draft_number, p.player_id, l.season
"""


RECENT_QUERY = f"""
SELECT draft_year, draft_number, player_id, full_name
FROM v_players
WHERE draft_year > {LAST_DRAFT} AND draft_number BETWEEN 1 AND 60
ORDER BY draft_year, draft_number, player_id
"""


def recent_slots(rows: list[tuple]) -> list[dict]:
    """Who went where in drafts too recent for four seasons. A slot the source lists twice is
    dropped rather than guessed."""
    by_slot: dict[tuple[int, int], list[tuple]] = {}
    for year, pick, pid, name in rows:
        by_slot.setdefault((year, pick), []).append((pid, name))
    return [
        {"year": year, "pick": pick, "id": who[0][0], "name": who[0][1]}
        for (year, pick), who in sorted(by_slot.items())
        if len(who) == 1
    ]


def build(rows: list[tuple], slots_by_year: dict[int, int]) -> list[dict]:
    """One entry per draft slot; seasons are [games, Game Score per game] for years 1-4."""
    by_slot: dict[tuple[int, int], dict] = {}
    for year, pick, pid, name, season, g, gs in rows:
        key = (year, pick)
        e = by_slot.setdefault(
            key,
            {"year": year, "pick": pick, "id": pid, "name": name, "seasons": [[0, 0.0]] * YEARS},
        )
        if e["id"] != pid:
            # Two players listed at one slot: keep the one with more games.
            continue
        if season is None:
            continue
        i = season - year
        seasons = list(e["seasons"])
        seasons[i] = [int(g), round(float(gs) / int(g), 2) if g else 0.0]
        e["seasons"] = seasons
    out = []
    for year in range(FIRST_DRAFT, LAST_DRAFT + 1):
        for pick in range(1, slots_by_year.get(year, 60) + 1):
            out.append(
                by_slot.get(
                    (year, pick),
                    {
                        "year": year,
                        "pick": pick,
                        "id": None,
                        "name": None,
                        "seasons": [[0, 0.0]] * YEARS,
                    },
                )
            )
    return out


def main(snapshot: str) -> None:
    import duckdb

    con = duckdb.connect(snapshot, read_only=True)
    rows = con.execute(QUERY).fetchall()
    slots = dict(
        con.execute(
            f"SELECT draft_year, max(draft_number) FROM v_players "
            f"WHERE draft_year BETWEEN {FIRST_DRAFT} AND {LAST_DRAFT} AND draft_number <= 60 "
            "GROUP BY draft_year"
        ).fetchall()
    )
    picks = build(rows, slots)
    recent = recent_slots(con.execute(RECENT_QUERY).fetchall())
    with open(snapshot, "rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    data = {
        "source": SOURCE,
        "exportedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "snapshotSha256": sha,
        "drafts": [FIRST_DRAFT, LAST_DRAFT],
        "years": YEARS,
        "picks": picks,
        "recent": recent,
    }
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    played = sum(1 for p in picks if p["id"] is not None)
    print(
        f"Wrote {len(picks)} draft slots ({played} players who played) "
        f"and {len(recent)} recent picks to {OUT}"
    )


if __name__ == "__main__":
    main(sys.argv[1])
