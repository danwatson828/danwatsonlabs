"""Export player profiles for the Front Office Hub's player pages.

Source: the same NBA Analytics database snapshot as stats_export.py (BallDontLie API box scores
and advanced box scores, https://api.balldontlie.io/v1), read-only. For each player with enough
recent minutes this writes data/nba/player_profiles.json:

- bio: height, weight, jersey, college, country, draft;
- one line per season for the regular season and the playoffs since 1996-97, with every box score
  total and minute-weighted advanced stats (usage, PIE, offensive and defensive rating, ...);
- on/off: the team's margin with him on the floor and off it, from box score plus-minus;
- with/without: the team's average margin in games he played and games he sat while on the roster;
- missed stretches: runs of 3+ straight team games he sat, with the reason when ESPN gives one;
- his last 10 games;
- the current injury report (ESPN).

The season under way comes from ESPN's box scores instead (espn_feed.py), since the database's
source stopped serving them; its advanced stats are estimates. Raw box scores stay out of the
repo. Run:
uv run python -m nba.profiles_export /path/to/nba_snapshot.duckdb [--current season.json]

The daily refresh can't reach the database, so it brings the season under way up to date from
ESPN alone (`refresh`), on top of the last full export:
uv run python -m nba.profiles_export --refresh nba/.cache/espn/season.json
"""

from __future__ import annotations

import hashlib
import json
import sys
from collections import Counter, defaultdict
from datetime import UTC, datetime
from pathlib import Path

from nba.espn_feed import name_key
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
                        "reason": _reason(run),
                    }
                )
            run = []
    return sorted(out, key=lambda a: a["from"], reverse=True)


def _reason(run: list[dict]) -> str | None:
    """The reason most games in the run gave; on a tie, the latest of those."""
    counts = Counter(g.get("reason") for g in run if g.get("reason"))
    if not counts:
        return None
    top = max(counts.values())
    return next(g["reason"] for g in reversed(run) if counts.get(g.get("reason")) == top)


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


#: ESPN positions -> the database's G/F/C.
POSITIONS = {"PG": "G", "SG": "G", "SF": "F", "PF": "F"}
BIO_FIELDS = (
    "height_raw",
    "height_inches",
    "weight_lbs",
    "jersey_number",
    "college",
    "country",
    "draft_year",
    "draft_round",
    "draft_number",
)


def match_ids(espn: dict[str, str], database: list[tuple[int, str]]) -> dict[str, int]:
    """ESPN athlete id -> database player id, by name. A name two players share matches none."""
    by_key: dict[str, set[int]] = defaultdict(set)
    for pid, name in database:
        by_key[name_key(name)].add(pid)
    out = {}
    for eid, name in espn.items():
        ids = by_key.get(name_key(name), set())
        if len(ids) == 1:
            out[eid] = next(iter(ids))
    return out


def merge_current(
    history: dict[int, list[dict]], current: list[dict], ids: dict[str, int]
) -> tuple[dict[int, list[dict]], dict[int, dict]]:
    """Swap the database's games for ESPN's in the seasons ESPN covers.

    A player the database doesn't have yet (a rookie) is keyed by his negative ESPN id and gets a
    bio with only a name and position.
    """
    seasons = {r["season"] for r in current}
    games = {pid: [g for g in rows if g["season"] not in seasons] for pid, rows in history.items()}
    bios: dict[int, dict] = {}
    for r in current:
        pid = ids.get(r["espn_id"], -int(r["espn_id"]))
        games.setdefault(pid, []).append(r)
        if pid < 0 and pid not in bios:
            bios[pid] = _rookie_bio(pid, r)
    for rows in games.values():
        rows.sort(key=lambda g: g["date"])
    return games, bios


def _rookie_bio(pid: int, row: dict) -> dict:
    """What a player the database doesn't have yet gets for a bio: his name and position."""
    return {
        "player_id": pid,
        "full_name": row["name"],
        "position": POSITIONS.get(row["position"], row["position"]),
        **dict.fromkeys(BIO_FIELDS),
    }


def _injury(report: dict) -> dict:
    """ESPN's written notes stay out: the status, injury and return date are the facts."""
    return {k: v for k, v in report.items() if k not in ("name", "comment")}


def _current_meta(current: dict) -> dict:
    keys = ("source", "sourceUrl", "season", "asOf", "games", "injuriesUpdated", "estimated")
    return {k: current.get(k) for k in (*keys, "notEstimated")}


def refresh(data: dict, current: dict) -> tuple[dict, int]:
    """A full export's profiles with the season under way rebuilt from ESPN alone.

    For every player: that season's lines, missed stretches, last 10 games and injury report,
    exactly as the full export builds them from the same rows; earlier seasons are kept as they
    were. Players are matched to the database by name against the players the full export saw
    (`databaseNames`), as the full export matches them. A player the database doesn't have who
    passes MIN_MINUTES gets a profile, as in the full export. A database player who passes it
    without a profile (too few minutes in earlier seasons) needs the database for his history,
    so he waits for the next full export: the count of those is returned.
    """
    season = current["season"]
    names = {r["espn_id"]: r["name"] for r in current["rows"]}
    names |= {eid: i["name"] for eid, i in current["injuries"].items() if i.get("name")}
    ids = match_ids(names, [(pid, name) for pid, name in data["databaseNames"]])
    pid_of = {eid: ids.get(eid, -int(eid)) for eid in names}
    rows: dict[int, list[dict]] = defaultdict(list)
    for r in current["rows"]:
        rows[pid_of[r["espn_id"]]].append(r)
    profiles = {p["id"]: p for p in data["players"]}
    pending = 0
    for pid, mine in rows.items():
        played = sum(r["minutes"] for r in mine if r["game_type"] == "regular")
        if pid in profiles or played < MIN_MINUTES:
            continue
        if pid > 0:
            pending += 1
            continue
        profiles[pid] = {**build_profile(_rookie_bio(pid, mine[0]), []), "injury": None}
    espn_of = {pid: eid for eid, pid in pid_of.items()}
    injuries = {pid_of[eid]: _injury(r) for eid, r in current["injuries"].items()}
    # Games before the season's first month belong to the seasons before it.
    start = f"{season}-08-01"
    for pid, p in profiles.items():
        mine = sorted(rows.get(pid, []), key=lambda g: g["date"])
        p["lines"] = sorted(
            [x for x in p["lines"] if x["season"] != season] + build_lines(mine),
            key=lambda x: (x["season"], x["type"]),
        )
        p["absences"] = sorted(
            [a for a in p["absences"] if a["season"] != season] + absences(mine),
            key=lambda a: a["from"],
            reverse=True,
        )
        p["recent"] = sorted(
            [r for r in p["recent"] if r["date"] < start] + recent_games(mine),
            key=lambda r: r["date"],
            reverse=True,
        )[:RECENT]
        p["injury"] = injuries.get(pid)
        p["espnId"] = espn_of.get(pid, p.get("espnId"))
    played_games = len({r["game_id"] for r in current["rows"] if r["game_type"] == "regular"})
    out = {
        **data,
        "asOf": current["asOf"],
        "current": _current_meta(current),
        "refreshedAt": datetime.now(UTC).date().isoformat(),
        "latestSeason": season_status(season, played_games),
        "players": [profiles[i] for i in sorted(profiles)],
    }
    return out, pending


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


#: Players matched by name must have played since this season, so a namesake from another era
#: (Gary Payton, Gary Payton II) can't take the match.
NAMES_FROM = 2019
RECENT_NAMES_QUERY = f"""
SELECT DISTINCT p.player_id, p.full_name FROM v_players p
JOIN v_player_games g USING (player_id)
WHERE g.season >= {NAMES_FROM}
"""


def main(snapshot: str, current_path: str | None = None) -> None:
    import duckdb

    digest = hashlib.sha256(Path(snapshot).read_bytes()).hexdigest()
    con = duckdb.connect(snapshot, read_only=True)
    ids = {r[0] for r in con.execute(PLAYERS_QUERY).fetchall()}
    current = json.loads(Path(current_path).read_text()) if current_path else None
    id_map: dict[str, int] = {}
    database_names = sorted(con.execute(RECENT_NAMES_QUERY).fetchall())
    if current:
        names = {r["espn_id"]: r["name"] for r in current["rows"]}
        names |= {eid: i["name"] for eid, i in current["injuries"].items() if i["name"]}
        id_map = match_ids(names, database_names)
        minutes: dict[str, float] = defaultdict(float)
        for r in current["rows"]:
            if r["game_type"] == "regular":
                minutes[r["espn_id"]] += r["minutes"]
        ids |= {id_map[e] for e, m in minutes.items() if m >= MIN_MINUTES and e in id_map}
    ids_list = sorted(ids)
    bios = {
        r["player_id"]: r
        for r in _rows(
            con.execute("SELECT * FROM v_players WHERE player_id IN (SELECT unnest(?))", [ids_list])
        )
    }
    games: dict[int, list[dict]] = defaultdict(list)
    for r in _rows(con.execute(GAMES_QUERY, [ids_list])):
        games[r["player_id"]].append(r)
    last_game = con.execute(
        "SELECT max(game_date) FROM v_games WHERE home_team_score IS NOT NULL"
    ).fetchone()[0]
    latest, played = con.execute(LATEST_SEASON_QUERY).fetchone()
    con.close()

    injuries: dict[int, dict] = {}
    meta: dict = {
        "source": SOURCE,
        "sourceUrl": "https://api.balldontlie.io/v1",
        "asOf": str(last_game),
    }
    if current:
        games, rookie_bios = merge_current(dict(games), current["rows"], id_map)
        minutes_by_pid: dict[int, float] = defaultdict(float)
        for pid, rows in games.items():
            minutes_by_pid[pid] = sum(
                g["minutes"]
                for g in rows
                if g["season"] == current["season"] and g["game_type"] == "regular"
            )
        bios |= {pid: b for pid, b in rookie_bios.items() if minutes_by_pid[pid] >= MIN_MINUTES}
        for eid, injury in current["injuries"].items():
            injuries[id_map.get(eid, -int(eid))] = _injury(injury)
        latest = current["season"]
        played = len({r["game_id"] for r in current["rows"] if r["game_type"] == "regular"})
        meta = {**meta, "asOf": current["asOf"], "current": _current_meta(current)}

    espn_of = {pid: eid for eid, pid in id_map.items()}
    profiles = [
        {
            **build_profile(bios[i], games.get(i, [])),
            "injury": injuries.get(i),
            "espnId": espn_of.get(i, str(-i) if i < 0 else None),
        }
        for i in sorted(bios)
    ]
    OUT.write_text(
        json.dumps(
            {
                **meta,
                "exportedAt": datetime.now(UTC).date().isoformat(),
                "snapshotSha256": digest,
                "firstSeason": FIRST_SEASON,
                "absencesFrom": ABSENCES_FROM,
                "latestSeason": season_status(latest, played),
                # Who the database knew, for matching ESPN's players without it (refresh).
                "databaseNames": [list(x) for x in database_names],
                "players": profiles,
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    unmatched = len({r["espn_id"] for r in current["rows"]} - id_map.keys()) if current else 0
    print(
        f"wrote {len(profiles)} profiles to {OUT} ({OUT.stat().st_size / 1e6:.1f} MB); "
        f"{unmatched} ESPN players not in the database"
    )


def main_refresh(current_path: str) -> None:
    data = json.loads(OUT.read_text())
    out, pending = refresh(data, json.loads(Path(current_path).read_text()))
    OUT.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(
        f"refreshed {len(out['players'])} profiles through {out['asOf']}; "
        f"{pending} database players need the next full export"
    )


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[0] == "--refresh":
        main_refresh(args[1])
    else:
        main(args[0], args[args.index("--current") + 1] if "--current" in args else None)
