"""Export player profiles for the Front Office Hub's player pages.

Source: the same NBA Analytics database snapshot as stats_export.py (BallDontLie API box scores
and advanced box scores, https://api.balldontlie.io/v1), read-only. For each player with enough
recent minutes this writes data/nba/player_profiles.json:

- bio: height, weight, jersey, college, country, draft;
- one line per season for the regular season and the playoffs since 1996-97, with every box score
  total and minute-weighted advanced stats (usage, PIE, offensive and defensive rating, ...);
- on/off: the team's margin with him on the floor and off it, from box score plus-minus;
- with/without: the team's average margin in games he played and games he sat while on the roster;
- missed stretches: runs of 3+ straight team games he sat. The source has no injury reasons;
- his last 10 games.

Raw box scores stay out of the repo. Run:
uv run python -m nba.profiles_export /path/to/nba_snapshot.duckdb
"""

from __future__ import annotations

import hashlib
import json
import sys
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

from nba.team_export import SEASON_GAMES

OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "player_profiles.json"

#: Advanced box scores start in 1996-97.
FIRST_SEASON = 1996
#: Box scores before 2022-23 leave out most DNP rows, so absences before then can't be seen.
ABSENCES_FROM = 2022
#: Players need this many regular-season minutes in one of the last four seasons (three
#: finished ones while a fourth is under way).
MIN_MINUTES = 100
#: Shortest run of missed games to call a missed stretch.
MIN_ABSENCE = 3
#: On/off needs plus-minus in this share of the games he played.
MIN_PM_COVERAGE = 0.8
RECENT = 10
#: Regular-season games in a full season, and the seasons that were shorter (team_export.py).
FULL_SEASON = 1230
SOURCE = (
    "BallDontLie API box scores and advanced box scores, via Dan Watson's NBA Analytics database"
)

LINE_TYPES = ("regular", "playoff")
TOTALS = (
    "fgm",
    "fga",
    "fg3m",
    "fg3a",
    "ftm",
    "fta",
    "oreb",
    "dreb",
    "reb",
    "ast",
    "stl",
    "blk",
    "tov",
    "pf",
    "pts",
)
#: Advanced stat -> JSON key. Percentages stay fractions.
ADVANCED = {
    "usg": "usg",
    "pie": "pie",
    "ortg": "ortg",
    "drtg": "drtg",
    "ast_pct": "astPct",
    "oreb_pct": "orebPct",
    "dreb_pct": "drebPct",
    "reb_pct": "rebPct",
    "tov_ratio": "tovRatio",
    "pace": "pace",
}


def _played(g: dict) -> bool:
    return not g["is_dnp"] and (g["minutes"] or 0) > 0


def _game_minutes(g: dict) -> float:
    return 48 + 5 * max(0, (g["period"] or 4) - 4)


def build_lines(games: list[dict]) -> list[dict]:
    """One line per season and game type (regular, playoff), summed across teams."""
    groups: dict[tuple[int, str], list[dict]] = defaultdict(list)
    for g in games:
        if g["game_type"] in LINE_TYPES:
            groups[(g["season"], g["game_type"])].append(g)

    lines = []
    for (season, kind), rows in sorted(groups.items()):
        played = [g for g in rows if _played(g)]
        minutes_by_team: dict[str, float] = defaultdict(float)
        for g in rows:
            minutes_by_team[g["team"]] += g["minutes"] or 0
        line = {
            "season": season,
            "type": kind,
            "team": max(minutes_by_team, key=lambda t: minutes_by_team[t]),
            "teams": len(minutes_by_team),
            "gp": len(played),
            "rostered": len(rows),
            "min": round(sum(g["minutes"] for g in played), 1),
        }
        for k in TOTALS:
            line[k] = sum(g[k] or 0 for g in played)
        with_pm = [g for g in played if g["pm"] is not None]
        line["pm"] = sum(g["pm"] for g in with_pm)
        line["pmGames"] = len(with_pm)
        line["adv"] = _advanced(played)
        line["onOff"] = on_off(rows)
        lines.append(line)
    return lines


def _advanced(played: list[dict]) -> dict:
    out = {}
    for src, key in ADVANCED.items():
        rows = [(g[src], g["minutes"]) for g in played if g[src] is not None]
        weight = sum(m for _, m in rows)
        if weight > 0:
            value = sum(v * m for v, m in rows) / weight
            out[key] = round(value, 3 if abs(value) < 1 else 1)
    return out


def on_off(games: list[dict]) -> dict | None:
    """Team margin with him on and off the floor, and in games he played vs sat.

    Off-court margin is the team's final margin minus his plus-minus; off-court minutes are the
    game's minutes (48, plus 5 per overtime) minus his. Missing when plus-minus is mostly absent.
    """
    played = [g for g in games if _played(g)]
    with_pm = [g for g in played if g["pm"] is not None]
    if not played or len(with_pm) < MIN_PM_COVERAGE * len(played):
        return None

    on_min = sum(g["minutes"] for g in with_pm)
    on_pm = sum(g["pm"] for g in with_pm)
    off_min = sum(_game_minutes(g) - g["minutes"] for g in with_pm)
    off_pm = sum(g["team_score"] - g["opp_score"] - g["pm"] for g in with_pm)
    sat = [g for g in games if not _played(g)]

    def margin(rows: list[dict]) -> float | None:
        if not rows:
            return None
        return round(sum(g["team_score"] - g["opp_score"] for g in rows) / len(rows), 2)

    return {
        "onMin": round(on_min, 1),
        "onPm": on_pm,
        "offMin": round(off_min, 1),
        "offPm": off_pm,
        "withGames": len(played),
        "withMargin": margin(played),
        "withoutGames": len(sat),
        "withoutMargin": margin(sat),
    }


def absences(games: list[dict]) -> list[dict]:
    """Runs of MIN_ABSENCE+ straight team games he sat, within one season and team."""
    out = []
    by_stint: dict[tuple[int, str], list[dict]] = defaultdict(list)
    for g in games:
        if g["season"] >= ABSENCES_FROM:
            by_stint[(g["season"], g["team"])].append(g)
    for (season, team), rows in sorted(by_stint.items()):
        run: list[dict] = []
        for g in [*sorted(rows, key=lambda g: g["date"]), None]:
            if g is not None and not _played(g):
                run.append(g)
                continue
            if len(run) >= MIN_ABSENCE:
                out.append(
                    {
                        "season": season,
                        "team": team,
                        "from": run[0]["date"],
                        "to": run[-1]["date"],
                        "games": len(run),
                    }
                )
            run = []
    return sorted(out, key=lambda a: a["from"], reverse=True)


def recent_games(games: list[dict]) -> list[dict]:
    """His last RECENT games played, newest first."""
    played = sorted((g for g in games if _played(g)), key=lambda g: g["date"], reverse=True)
    return [
        {
            "date": g["date"],
            "type": g["game_type"],
            "opp": g["opp"],
            "home": bool(g["is_home"]),
            "teamScore": g["team_score"],
            "oppScore": g["opp_score"],
            "min": round(g["minutes"], 1),
            **{k: g[k] or 0 for k in TOTALS},
            "pm": g["pm"],
        }
        for g in played[:RECENT]
    ]


def season_status(season: int, games_played: int) -> dict:
    """How far along the latest season is: regular-season games played of those scheduled."""
    scheduled = SEASON_GAMES.get(season, FULL_SEASON)
    return {
        "season": season,
        "gamesPlayed": games_played,
        "progress": round(games_played / scheduled, 3),
        "complete": games_played >= scheduled,
    }


def build_profile(bio: dict, games: list[dict]) -> dict:
    return {
        "id": bio["player_id"],
        "name": bio["full_name"],
        "position": bio["position"] or "",
        "bio": {
            "heightRaw": bio["height_raw"],
            "heightInches": bio["height_inches"],
            "weight": bio["weight_lbs"],
            "jersey": bio["jersey_number"],
            "college": bio["college"],
            "country": bio["country"],
            "draftYear": bio["draft_year"],
            "draftRound": bio["draft_round"],
            "draftNumber": bio["draft_number"],
        },
        "lines": build_lines(games),
        "absences": absences(games),
        "recent": recent_games(games),
    }


GAMES_QUERY = f"""
WITH g AS (
  SELECT g.player_id, g.game_id, CAST(g.game_date AS VARCHAR) AS date, g.season, g.game_type,
         t.abbreviation AS team, o.abbreviation AS opp, g.is_home,
         coalesce(g.minutes_played, 0) AS minutes, g.is_dnp,
         g.fgm, g.fga, g.fg3m, g.fg3a, g.ftm, g.fta, g.oreb, g.dreb, g.reb, g.ast, g.stl, g.blk,
         g.turnover AS tov, g.pf, g.pts, g.plus_minus AS pm,
         CASE WHEN g.is_home THEN v.home_team_score ELSE v.visitor_team_score END AS team_score,
         CASE WHEN g.is_home THEN v.visitor_team_score ELSE v.home_team_score END AS opp_score,
         v.period,
         a.usage_percentage AS usg, a.pie, a.offensive_rating AS ortg,
         a.defensive_rating AS drtg, a.assist_percentage AS ast_pct,
         a.offensive_rebound_percentage AS oreb_pct, a.defensive_rebound_percentage AS dreb_pct,
         a.rebound_percentage AS reb_pct, a.turnover_ratio AS tov_ratio, a.pace
  FROM v_player_games g
  JOIN v_games v USING (game_id)
  LEFT JOIN v_teams t ON t.team_id = g.team_id
  LEFT JOIN v_teams o ON o.team_id = g.opponent_team_id
  LEFT JOIN player_advanced_stats a ON a.player_id = g.player_id AND a.game_id = g.game_id
  WHERE g.season >= {FIRST_SEASON} AND v.status_state = 'final' 
)
SELECT * FROM g WHERE player_id IN (SELECT unnest(?))
ORDER BY player_id, date
"""

PLAYERS_QUERY = f"""
SELECT player_id FROM v_player_season_totals
WHERE game_type = 'regular'
  AND season >= (SELECT max(season) - 3 FROM v_games WHERE game_type = 'regular')
GROUP BY player_id, season HAVING sum(minutes) >= {MIN_MINUTES}
"""


LATEST_SEASON_QUERY = """
SELECT season, count(*) FROM v_games
WHERE game_type = 'regular' AND status_state = 'final'
  AND season = (SELECT max(season) FROM v_games WHERE game_type = 'regular'
                AND status_state = 'final')
GROUP BY season
"""


def _rows(cur) -> list[dict]:
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]


def main(snapshot: str) -> None:
    import duckdb

    digest = hashlib.sha256(Path(snapshot).read_bytes()).hexdigest()
    con = duckdb.connect(snapshot, read_only=True)
    ids = sorted({r[0] for r in con.execute(PLAYERS_QUERY).fetchall()})
    bios = {
        r["player_id"]: r
        for r in _rows(
            con.execute("SELECT * FROM v_players WHERE player_id IN (SELECT unnest(?))", [ids])
        )
    }
    games: dict[int, list[dict]] = defaultdict(list)
    for r in _rows(con.execute(GAMES_QUERY, [ids])):
        games[r["player_id"]].append(r)
    last_game = con.execute(
        "SELECT max(game_date) FROM v_games WHERE home_team_score IS NOT NULL"
    ).fetchone()[0]
    latest, played = con.execute(LATEST_SEASON_QUERY).fetchone()
    con.close()

    profiles = [build_profile(bios[i], games[i]) for i in ids if i in bios]
    OUT.write_text(
        json.dumps(
            {
                "source": SOURCE,
                "sourceUrl": "https://api.balldontlie.io/v1",
                "asOf": str(last_game),
                "exportedAt": datetime.now(UTC).date().isoformat(),
                "snapshotSha256": digest,
                "firstSeason": FIRST_SEASON,
                "absencesFrom": ABSENCES_FROM,
                "latestSeason": season_status(latest, played),
                "players": profiles,
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    print(f"wrote {len(profiles)} profiles to {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main(sys.argv[1])
