"""Export regular-season player stats for the Front Office Hub.

Source: Dan's NBA Analytics database, which ingests box scores from the BallDontLie API
(https://api.balldontlie.io/v1). This script reads its published snapshot read-only and
writes per-player season totals to data/nba/player_seasons.json. Raw box scores stay out
of the repo; only season totals are committed. See docs/data/stats-source.md.

Run: uv run python -m nba.stats_export /path/to/nba_snapshot.duckdb
"""

from __future__ import annotations

import hashlib
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "player_seasons.json"

#: Seasons by start year: 2001 is 2001-02. From three seasons before the first one with 30
#: teams (2004-05, team_export.py), so every replayed season has a full lookback, and the
#: projections are backtested on many seasons, not one, with ranges set from pooled misses.
SEASONS = tuple(range(2001, 2026))
#: Players below this many minutes in every exported season are left out.
MIN_MINUTES = 100

STATS = (
    "gp",
    "min",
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
)

QUERY = f"""
SELECT t.player_id, p.full_name, p.position, p.current_team_abbreviation AS team,
       t.season, t.team_id, tm.abbreviation AS season_team,
       t.games_played AS gp, t.minutes AS min, t.pts, t.reb, t.oreb, t.dreb, t.ast, t.stl,
       t.blk, t.turnover AS tov, t.pf, t.fg3m, t.fga, t.fta, t.fgm, t.ftm
FROM v_player_season_totals t
JOIN v_players p USING (player_id)
LEFT JOIN v_teams tm ON tm.team_id = t.team_id
WHERE t.game_type = 'regular' AND t.season IN {SEASONS}
ORDER BY t.player_id, t.season, t.team_id
"""


def build_players(rows: list[dict]) -> list[dict]:
    """Sum each player's season across teams; keep players with enough minutes in some season.

    Each season also records the team he played the most minutes for that season (`team`),
    so a season can be tied to the roster it was played on; the player's top-level `team` is
    his current one.
    """
    players: dict[int, dict] = {}
    most: dict[tuple[int, int], float] = {}
    for r in rows:
        p = players.setdefault(
            r["player_id"],
            {
                "id": r["player_id"],
                "name": r["full_name"],
                "position": r["position"] or "",
                "team": r["team"] or "",
                "seasons": {},
            },
        )
        s = p["seasons"].setdefault(r["season"], {"season": r["season"], "teams": 0})
        s["teams"] += 1
        key = (r["player_id"], r["season"])
        if (r["min"] or 0) > most.get(key, -1):
            most[key] = r["min"] or 0
            s["team"] = r.get("season_team") or ""
        for k in STATS:
            s[k] = s.get(k, 0) + (r[k] or 0)

    out = []
    for p in players.values():
        seasons = [p["seasons"][k] for k in sorted(p["seasons"])]
        if not any(s["min"] >= MIN_MINUTES for s in seasons):
            continue
        for s in seasons:
            s["min"] = round(s["min"], 1)
        out.append({**p, "seasons": seasons})
    return sorted(out, key=lambda p: p["id"])


def main(snapshot: str) -> None:
    import duckdb

    digest = hashlib.sha256(Path(snapshot).read_bytes()).hexdigest()
    con = duckdb.connect(snapshot, read_only=True)
    cur = con.execute(QUERY)
    cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
    last_game = con.execute(
        "SELECT max(game_date) FROM v_games WHERE season = ? AND game_type = 'regular'",
        [max(SEASONS)],
    ).fetchone()[0]
    con.close()

    players = build_players(rows)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(
            {
                "source": "BallDontLie API box scores, via Dan Watson's NBA Analytics database",
                "sourceUrl": "https://api.balldontlie.io/v1",
                "asOf": str(last_game),
                "exportedAt": datetime.now(UTC).date().isoformat(),
                "snapshotSha256": digest,
                "seasons": [f"{y}-{str(y + 1)[2:]}" for y in SEASONS],
                "gameType": "regular season",
                "players": players,
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    print(f"wrote {len(players)} players to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1])
