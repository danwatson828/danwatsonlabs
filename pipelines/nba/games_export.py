"""Every regular-season game result, 2013-14 to 2025-26, for the in-season forecast's backtest.

Same source as stats_export.py: BallDontLie box scores via Dan Watson's NBA Analytics
database, read-only. Writes data/nba/games.json: per season, one row per game
[date, home, away, home score, away score]. The forecast (packages/player-model/src/season.ts)
is replayed on these seasons from fixed points in the schedule and scored on how they ended.

Run: uv run python -m nba.games_export /path/to/nba_snapshot.duckdb
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

from nba.stats_export import SEASONS
from nba.team_export import SEASON_GAMES

OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "games.json"
FULL_SEASON = 1230

QUERY = f"""
SELECT season, CAST(game_date AS VARCHAR) AS date, home_team_abbreviation AS home,
       visitor_team_abbreviation AS away, home_team_score AS home_score,
       visitor_team_score AS away_score
FROM v_games
WHERE game_type = 'regular' AND status_state = 'final' AND season IN {SEASONS}
ORDER BY season, game_date, game_id
"""


def compact(rows: list[dict], expected: dict[int, int]) -> dict[str, list[list]]:
    """Rows by season; stops if a season doesn't have every game it should."""
    out: dict[str, list[list]] = defaultdict(list)
    for r in rows:
        out[str(r["season"])].append(
            [r["date"], r["home"], r["away"], r["home_score"], r["away_score"]]
        )
    for season, n in expected.items():
        got = len(out.get(str(season), []))
        if got != n:
            sys.exit(f"{season}: {got} games, expected {n}. Stopping.")
    return dict(out)


def main(snapshot: str) -> None:
    import duckdb

    con = duckdb.connect(snapshot, read_only=True)
    cur = con.execute(QUERY)
    cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
    last = con.execute("SELECT max(game_date) FROM v_games WHERE game_type = 'regular'").fetchone()
    con.close()
    seasons = compact(rows, {s: SEASON_GAMES.get(s, FULL_SEASON) for s in SEASONS})
    OUT.write_text(
        json.dumps(
            {
                "source": "BallDontLie API box scores, via Dan Watson's NBA Analytics database",
                "sourceUrl": "https://api.balldontlie.io/v1",
                "asOf": str(last[0]),
                "exportedAt": datetime.now(UTC).date().isoformat(),
                "columns": ["date", "home", "away", "homeScore", "awayScore"],
                "seasons": seasons,
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    print(f"wrote {sum(len(g) for g in seasons.values())} games to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1])
