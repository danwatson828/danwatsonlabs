"""Export regular-season team results and ratings for the Front Office Hub.

Same source as stats_export.py: BallDontLie box scores via Dan Watson's NBA Analytics
database, read-only. Writes data/nba/team_seasons.json.

Possessions are estimated from the box score (FGA + 0.44 FTA - OREB + TOV), averaged over
both teams in a game. Ratings are points per 100 of those possessions.

Run: uv run python -m nba.team_export /path/to/nba_snapshot.duckdb
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

#: Team seasons by start year, from 2004-05: the first with 30 teams (Charlotte rejoined) and
#: today's six divisions. The data writes every franchise under its current code.
SEASONS = tuple(range(2004, 2026))

#: Regular-season games per season when it wasn't 1,230: 2011-12 started late after the
#: lockout (66 games a team); one 2012-13 game (Boston at Indiana, after the Boston Marathon
#: bombing) was never played; 2019-20 stopped for COVID-19 and finished in the bubble; 2020-21
#: was cut to 72 games a team.
SEASON_GAMES = {2011: 990, 2012: 1229, 2019: 1059, 2020: 1080}

OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "team_seasons.json"

# One row per team per game: its box-score sums, the official scores, and the opponent's sums.
QUERY = f"""
WITH box AS (
  SELECT game_id, team_id, sum(fga) fga, sum(fta) fta, sum(oreb) oreb,
         sum(turnover) tov, sum(pts) pts
  FROM player_stats GROUP BY game_id, team_id
)
SELECT g.season, g.game_id, b.team_id, t.abbreviation, t.full_name,
       CASE WHEN b.team_id = g.home_team_id THEN g.home_team_score ELSE g.visitor_team_score END
         AS pts_for,
       CASE WHEN b.team_id = g.home_team_id THEN g.visitor_team_score ELSE g.home_team_score END
         AS pts_against,
       b.pts AS box_pts,
       b.fga + 0.44 * b.fta - b.oreb + b.tov AS poss,
       o.fga + 0.44 * o.fta - o.oreb + o.tov AS opp_poss
FROM box b
JOIN v_games g ON g.game_id = b.game_id
JOIN box o ON o.game_id = b.game_id AND o.team_id <> b.team_id
JOIN v_teams t ON t.team_id = b.team_id
WHERE g.game_type = 'regular' AND g.season IN {SEASONS}
ORDER BY g.season, b.team_id, g.game_id
"""


def build_teams(rows: list[dict]) -> tuple[list[dict], dict[int, int]]:
    """Team seasons, plus per season the games where player points don't sum to the score."""
    teams: dict[tuple[int, int], dict] = {}
    mismatches: dict[int, int] = {}
    for r in rows:
        k = (r["season"], r["team_id"])
        t = teams.setdefault(
            k,
            {
                "season": r["season"],
                "id": r["team_id"],
                "abbreviation": r["abbreviation"],
                "name": r["full_name"],
                "gp": 0,
                "wins": 0,
                "ptsFor": 0,
                "ptsAgainst": 0,
                "poss": 0.0,
            },
        )
        t["gp"] += 1
        t["wins"] += r["pts_for"] > r["pts_against"]
        t["ptsFor"] += r["pts_for"]
        t["ptsAgainst"] += r["pts_against"]
        t["poss"] += (float(r["poss"]) + float(r["opp_poss"])) / 2
        if r["box_pts"] != r["pts_for"]:
            mismatches[r["season"]] = mismatches.get(r["season"], 0) + 1

    out = []
    for t in teams.values():
        gp, poss = t["gp"], t["poss"]
        out.append(
            {
                **{k: t[k] for k in ("season", "id", "abbreviation", "name", "gp", "wins")},
                "losses": gp - t["wins"],
                "margin": round((t["ptsFor"] - t["ptsAgainst"]) / gp, 2),
                "pace": round(poss / gp, 1),
                "offRating": round(100 * t["ptsFor"] / poss, 1),
                "defRating": round(100 * t["ptsAgainst"] / poss, 1),
                "netRating": round(100 * (t["ptsFor"] - t["ptsAgainst"]) / poss, 1),
            }
        )
    return sorted(out, key=lambda t: (t["season"], t["id"])), mismatches


def main(snapshot: str) -> None:
    import duckdb

    con = duckdb.connect(snapshot, read_only=True)
    cur = con.execute(QUERY)
    cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
    con.close()

    teams, mismatches = build_teams(rows)
    for season in SEASONS:
        n = sum(t["season"] == season for t in teams)
        games = sum(t["gp"] for t in teams if t["season"] == season)
        expected = 2 * SEASON_GAMES.get(season, 1230)
        if n != 30 or games != expected:
            sys.exit(
                f"{season}: {n} teams, {games} team-games; expected 30 and {expected}. Stopping."
            )
    OUT.write_text(
        json.dumps(
            {
                "source": "BallDontLie API box scores, via Dan Watson's NBA Analytics database",
                "seasons": [f"{y}-{str(y + 1)[2:]}" for y in SEASONS],
                "possessions": "estimated: FGA + 0.44 FTA - OREB + TOV, both teams averaged",
                "boxScoreMismatches": {str(k): v for k, v in sorted(mismatches.items())},
                "teams": teams,
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    print(f"wrote {len(teams)} team seasons to {OUT}; score mismatches by season: {mismatches}")


if __name__ == "__main__":
    main(sys.argv[1])
