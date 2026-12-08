"""How far every team got in each postseason, 2004-05 to 2025-26, to backtest the title odds.

Same source as games_export.py: BallDontLie box scores via Dan Watson's NBA Analytics database,
read-only. A series is every playoff game between two teams in a season; its winner is the team
with four wins. A team's round reached is 1 plus the series it won (1 = lost in round 1,
5 = champion). Play-in games are not series: the source tags some as playoff games, and a
pairing with no team at four wins is dropped. Every season must come out as a full bracket
(16, 8, 4, 2 and 1 teams per round) or the export stops.

Writes data/nba/playoffs.json: per season, team -> round reached. Teams that missed the
playoffs are left out (round 0).

Run: uv run python -m nba.playoffs_export /path/to/nba_snapshot.duckdb
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "playoffs.json"
#: Every postseason with 30 teams (team_export.py).
SEASONS = tuple(range(2004, 2026))

QUERY = f"""
SELECT season, home_team_abbreviation AS home, visitor_team_abbreviation AS away,
       home_team_score AS home_score, visitor_team_score AS away_score
FROM v_games
WHERE game_type = 'playoff' AND status_state = 'final' AND season IN {SEASONS}
ORDER BY season, game_date, game_id
"""


def rounds_reached(rows: list[dict]) -> dict[str, dict[str, int]]:
    """Season -> team -> round reached (1-5), from playoff game rows."""
    wins: dict[int, dict[tuple[str, str], dict[str, int]]] = defaultdict(
        lambda: defaultdict(lambda: defaultdict(int))
    )
    for r in rows:
        pair = tuple(sorted((r["home"], r["away"])))
        winner = r["home"] if r["home_score"] > r["away_score"] else r["away"]
        wins[r["season"]][pair][winner] += 1

    out: dict[str, dict[str, int]] = {}
    for season, pairs in sorted(wins.items()):
        reached: dict[str, int] = {}
        for pair, w in pairs.items():
            if max(w.values()) < 4:
                continue  # a play-in game, not a series
            for team in pair:
                reached.setdefault(team, 1)
            winner = max(w, key=w.get)
            reached[winner] += 1
        counts = [sum(1 for r in reached.values() if r >= k) for k in range(1, 6)]
        if counts != [16, 8, 4, 2, 1]:
            sys.exit(f"{season}: teams per round {counts}, expected [16, 8, 4, 2, 1]. Stopping.")
        out[str(season)] = dict(sorted(reached.items()))
    return out


def main(snapshot: str) -> None:
    import duckdb

    con = duckdb.connect(snapshot, read_only=True)
    cur = con.execute(QUERY)
    cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
    last = con.execute(
        f"SELECT max(game_date) FROM v_games WHERE game_type = 'playoff' AND season IN {SEASONS}"
    ).fetchone()
    con.close()
    seasons = rounds_reached(rows)
    missing = [s for s in SEASONS if str(s) not in seasons]
    if missing:
        sys.exit(f"No playoff games for {missing}. Stopping.")
    OUT.write_text(
        json.dumps(
            {
                "source": "BallDontLie API box scores, via Dan Watson's NBA Analytics database",
                "sourceUrl": "https://api.balldontlie.io/v1",
                "asOf": str(last[0]),
                "exportedAt": datetime.now(UTC).date().isoformat(),
                "note": "Round reached: 1 lost in round 1, 2 round 2, 3 conference finals, "
                "4 Finals, 5 champion. Teams not listed missed the playoffs.",
                "seasons": seasons,
            },
            indent=1,
        )
        + "\n"
    )
    print(f"wrote {len(seasons)} postseasons to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1])
