"""This season's box scores and injury report, from ESPN's public site API.

Why ESPN: the NBA Analytics database gets box scores from BallDontLie, whose free tier stopped
serving them (HTTP 401, 2026-12-06), and cdn.nba.com refuses automated requests (HTTP 403). ESPN's
site API serves every game's box score, who sat and why, and the league injury report, with no
key. See docs/data/stats-source.md.

Endpoints (BASE + ...):
- /scoreboard?dates=YYYYMMDD: that day's games, the season type and whether each is final;
- /summary?event=ID: one game's box score, with DNP reasons and the players ruled out;
- /injuries: the current league injury report.

Requests go one at a time, DELAY seconds apart, and every response is cached under
pipelines/nba/.cache/espn (git-ignored). A final game's summary is fetched once; a day's
scoreboard is fetched again only while it has games that aren't final.

Advanced stats are estimated from each box score with the published formulas
(estimate_advanced). Offensive and defensive rating need to know who was on the floor, which a
box score doesn't say, so they are left out.

Run: uv run python -m nba.espn_feed [--through YYYY-MM-DD]
Then: uv run python -m nba.profiles_export SNAPSHOT --current .cache/espn/season.json
"""

from __future__ import annotations

import json
import re
import sys
import time
import unicodedata
from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
CACHE = Path(__file__).resolve().parent / ".cache" / "espn"
#: Seconds between requests.
DELAY = 1.0
USER_AGENT = "Mozilla/5.0 (compatible; nba-pipeline/1.0)"
SOURCE = "ESPN site API box scores and injury report"

#: ESPN team abbreviations that differ from the NBA's.
TEAM_CODES = {"GS": "GSW", "NY": "NYK", "SA": "SAS", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}
#: ESPN season types: 1 preseason, 2 regular season, 3 postseason, 5 play-in.
SEASON_TYPES = {2: "regular", 3: "playoff", 5: "play_in"}
#: Competition type of the NBA Cup final, which isn't counted in the standings or season totals.
CUP_FINAL = "CC"
#: Box scores are dated by the Eastern calendar day, as the NBA and the database date them.
EASTERN = ZoneInfo("America/New_York")
COUNTS = (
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
ADVANCED = ("usg", "pie", "ast_pct", "oreb_pct", "dreb_pct", "reb_pct", "tov_ratio", "pace")
#: Needs lineups, which a box score doesn't have.
NOT_ESTIMATED = ("ortg", "drtg")
#: Official / estimated, season lines of 500+ minutes, fitted on 2023-24 and 2024-25 and checked
#: on 2025-26 by nba.estimate_check. Mostly team rebounds and turnovers, which official team
#: totals include and players' sums don't. Stats within 1% of official are left alone.
SCALE = {
    "usg": 0.968,
    "ast_pct": 0.992,
    "oreb_pct": 0.874,
    "dreb_pct": 0.888,
    "reb_pct": 0.884,
}
#: Nicknames one source uses and the other doesn't: name_key(alias) -> name_key(name).
ALIASES = {
    "ace bailey": "airious bailey",
    "alex sarr": "alexandre sarr",
    "bones hyland": "nahshon hyland",
    "bub carrington": "carlton carrington",
    "david jones garcia": "david jones",
    "nic claxton": "nicolas claxton",
    # ESPN puts the family name last; the database keeps Chinese order.
    "yang hansen": "hansen yang",
}


def nba_code(abbr: str) -> str:
    return TEAM_CODES.get(abbr, abbr)


def game_type(season_type: int, competition_type: str | None) -> str | None:
    """regular, cup_final, playoff, play_in, or None for preseason and exhibitions."""
    if season_type == 2 and competition_type == CUP_FINAL:
        return "cup_final"
    return SEASON_TYPES.get(season_type)


def local_date(iso: str) -> str:
    """The Eastern calendar day of an ESPN UTC timestamp like 2026-12-07T03:30Z."""
    return datetime.fromisoformat(iso).astimezone(EASTERN).date().isoformat()


def name_key(name: str) -> str:
    """nameKey from @dwl/player-model, plus ALIASES: no accents, punctuation, case or Jr./II."""
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    plain = re.sub(r"[^a-z ]", "", plain)
    words = [w for w in plain.split() if w not in ("jr", "sr", "ii", "iii", "iv")]
    key = " ".join(words)
    return ALIASES.get(key, key)


def parse_scoreboard(sb: dict) -> list[dict]:
    out = []
    for e in sb.get("events", []):
        c = e["competitions"][0]
        final = bool(c["status"]["type"].get("completed"))
        side = {t["homeAway"]: t for t in c.get("competitors", [])}
        code = {h: nba_code(t["team"]["abbreviation"]) for h, t in side.items()}
        score = {h: int(t["score"]) for h, t in side.items() if final and t.get("score")}
        out.append(
            {
                "id": e["id"],
                "date": local_date(e["date"]),
                "type": game_type(e["season"]["type"], (c.get("type") or {}).get("abbreviation")),
                "final": final,
                "home": code.get("home", ""),
                "away": code.get("away", ""),
                "homeScore": score.get("home"),
                "awayScore": score.get("away"),
            }
        )
    return out


#: The 30 NBA team codes; anything else on a schedule (TBD Cup slots) is skipped.
NBA_CODES = frozenset(
    {"ATL", "BKN", "BOS", "CHA", "CHI", "CLE", "DAL", "DEN", "DET", "GSW", "HOU", "IND", "LAC"}
    | {"LAL", "MEM", "MIA", "MIL", "MIN", "NOP", "NYK", "OKC", "ORL", "PHI", "PHX", "POR", "SAC"}
    | {"SAS", "TOR", "UTA", "WAS"}
)


def schedule(events: list[dict]) -> dict:
    """Regular-season results so far and games to come, both as compact rows by date."""
    played, upcoming = [], []
    for e in sorted(events, key=lambda e: (e["date"], e["id"])):
        if e["type"] != "regular" or not {e["home"], e["away"]} <= NBA_CODES:
            continue
        if e["final"]:
            played.append([e["date"], e["home"], e["away"], e["homeScore"], e["awayScore"]])
        else:
            upcoming.append([e["date"], e["home"], e["away"]])
    return {"played": played, "upcoming": upcoming}


def played_numbers(played: list[list], rows: list[dict]) -> dict:
    """Which of his team's regular-season games each player played, by game number (each team's
    results in date order, as in `played`), written as runs ("1-12,15"): the forecast reads who
    sat from it."""
    from nba.games_missed_export import runs

    number: dict[tuple[str, str], int] = {}
    games: dict[str, int] = defaultdict(int)
    for d, home, away, *_ in played:
        for team in (home, away):
            games[team] += 1
            number[(d, team)] = games[team]
    seen: dict[str, dict[str, set[int]]] = defaultdict(lambda: defaultdict(set))
    names: dict[str, str] = {}
    for r in rows:
        n = number.get((r["date"], r["team"]))
        if r["game_type"] != "regular" or r["is_dnp"] or n is None:
            continue
        seen[r["team"]][r["espn_id"]].add(n)
        names[r["espn_id"]] = r["name"]
    return {
        "games": dict(sorted(games.items())),
        "played": {
            t: {pid: runs(sorted(ns)) for pid, ns in sorted(ps.items(), key=lambda kv: int(kv[0]))}
            for t, ps in sorted(seen.items())
        },
        "names": dict(sorted(names.items(), key=lambda kv: int(kv[0]))),
    }


def _sentence(s: str) -> str:
    return s[:1].upper() + s[1:].lower()


def injury_text(details: dict) -> str | None:
    """'Left shoulder (sprain)' from ESPN's injury details."""
    kind = details.get("type")
    if not kind:
        return None
    side = details.get("side")
    text = f"{side} {kind.lower()}" if side in ("Left", "Right") else kind
    if details.get("detail") and details["detail"] != "Not Specified":
        text += f" ({details['detail'].lower()})"
    return _sentence(text)


def _int(s: str) -> int:
    return int(s.replace("+", "")) if s and s not in ("--", "-") else 0


def _line(stats: list[str], keys: list[str]) -> dict:
    v = dict(zip(keys, stats, strict=True))

    def pair(k: str) -> tuple[int, int]:
        made, att = v[k].split("-")
        return int(made), int(att)

    fgm, fga = pair("fieldGoalsMade-fieldGoalsAttempted")
    fg3m, fg3a = pair("threePointFieldGoalsMade-threePointFieldGoalsAttempted")
    ftm, fta = pair("freeThrowsMade-freeThrowsAttempted")
    pm = v.get("plusMinus", "")
    return {
        "minutes": float(_int(v["minutes"])),
        "fgm": fgm,
        "fga": fga,
        "fg3m": fg3m,
        "fg3a": fg3a,
        "ftm": ftm,
        "fta": fta,
        "oreb": _int(v["offensiveRebounds"]),
        "dreb": _int(v["defensiveRebounds"]),
        "reb": _int(v["rebounds"]),
        "ast": _int(v["assists"]),
        "stl": _int(v["steals"]),
        "blk": _int(v["blocks"]),
        "tov": _int(v["turnovers"]),
        "pf": _int(v["fouls"]),
        "pts": _int(v["points"]),
        "pm": _int(pm) if pm not in ("", "--") else None,
    }


def _empty() -> dict:
    return {"minutes": 0.0, **dict.fromkeys(COUNTS, 0), "pm": None}


def _ratio(num: float, den: float) -> float | None:
    return num / den if den > 0 else None


def _events(t: dict) -> float:
    """NBA.com PIE's tally of one line: the good things minus the bad."""
    return (
        t["pts"]
        + t["fgm"]
        + t["ftm"]
        - t["fga"]
        - t["fta"]
        + t["dreb"]
        + 0.5 * t["oreb"]
        + t["ast"]
        + t["stl"]
        + 0.5 * t["blk"]
        - t["pf"]
        - t["tov"]
    )


def _possessions(t: dict) -> float:
    return t["fga"] + 0.44 * t["fta"] - t["oreb"] + t["tov"]


def estimate_advanced(p: dict, tm: dict, opp: dict, *, game_minutes: float) -> dict:
    """Advanced stats from one box score line, his team's totals and the opponent's.

    Usage, assist, rebound percentages: Basketball-Reference glossary
    (https://www.basketball-reference.com/about/glossary.html). Turnover ratio, PIE and pace:
    NBA.com stats glossary (https://www.nba.com/stats/help/glossary). Percentages are fractions;
    turnover ratio is per 100 plays he finished.

    Three stand-ins, since a box score can't say who was on the floor when: the official per-game
    PIE in the database counts only the game's events while he played, so his share of the
    minutes scales the game's total; pace is the whole game's, not his minutes'; and the team
    totals are the players' sums, without team rebounds and turnovers. SCALE corrects the level.
    """
    mp = p["minutes"]
    five = game_minutes  # team minutes / 5
    return {
        "usg": _ratio(
            (p["fga"] + 0.44 * p["fta"] + p["tov"]) * five,
            mp * (tm["fga"] + 0.44 * tm["fta"] + tm["tov"]),
        ),
        "ast_pct": _ratio(p["ast"], (mp / five) * tm["fgm"] - p["fgm"]) if mp else None,
        "oreb_pct": _ratio(p["oreb"] * five, mp * (tm["oreb"] + opp["dreb"])),
        "dreb_pct": _ratio(p["dreb"] * five, mp * (tm["dreb"] + opp["oreb"])),
        "reb_pct": _ratio(p["reb"] * five, mp * (tm["reb"] + opp["reb"])),
        "tov_ratio": _ratio(100 * p["tov"], p["fga"] + 0.44 * p["fta"] + p["ast"] + p["tov"]),
        "pie": _ratio(_events(p), (mp / game_minutes) * (_events(tm) + _events(opp))),
        "pace": 48 * (_possessions(tm) + _possessions(opp)) / 2 / game_minutes,
    }


def scaled(adv: dict) -> dict:
    return {k: v * SCALE.get(k, 1) if v is not None else None for k, v in adv.items()}


def parse_game(summary: dict) -> list[dict]:
    """Every player's row for one final game, in profiles_export's game shape.

    Players ruled out and left off the box score get a did-not-play row with the injury as the
    reason. Preseason and exhibition games return nothing.
    """
    header = summary["header"]
    comp = header["competitions"][0]
    kind = game_type(header["season"]["type"], (comp.get("type") or {}).get("abbreviation"))
    if kind is None:
        return []
    sides = {c["team"]["abbreviation"]: c for c in comp["competitors"]}
    period = max(len(c.get("linescores") or []) for c in comp["competitors"]) or 4
    game_minutes = 48 + 5 * max(0, period - 4)
    base = {
        "game_id": f"espn:{comp['id']}",
        "date": local_date(comp["date"]),
        "season": header["season"]["year"] - 1,
        "game_type": kind,
        "period": period,
    }

    rows: dict[str, list[dict]] = defaultdict(list)
    for block in summary["boxscore"]["players"]:
        abbr = block["team"]["abbreviation"]
        stat = block["statistics"][0]
        for a in stat["athletes"]:
            played = bool(a.get("stats")) and not a.get("didNotPlay")
            line = _line(a["stats"], stat["keys"]) if played else _empty()
            dnp = line["minutes"] <= 0
            rows[abbr].append(
                {
                    "espn_id": str(a["athlete"]["id"]),
                    "name": a["athlete"]["displayName"],
                    "position": (a["athlete"].get("position") or {}).get("abbreviation", ""),
                    **line,
                    "is_dnp": dnp,
                    "reason": _sentence(a["reason"]) if dnp and a.get("reason") else None,
                }
            )
    for team in summary.get("injuries", []):
        abbr = team["team"]["abbreviation"]
        listed = {r["espn_id"] for r in rows[abbr]}
        for i in team.get("injuries", []):
            aid = str(i["athlete"]["id"])
            if i.get("status") != "Out" or aid in listed:
                continue
            rows[abbr].append(
                {
                    "espn_id": aid,
                    "name": i["athlete"]["displayName"],
                    "position": (i["athlete"].get("position") or {}).get("abbreviation", ""),
                    **_empty(),
                    "is_dnp": True,
                    "reason": injury_text(i.get("details") or {}),
                }
            )

    totals = {
        abbr: {k: sum(r[k] for r in rs if not r["is_dnp"]) for k in COUNTS}
        for abbr, rs in rows.items()
    }
    out = []
    for abbr, rs in rows.items():
        (opp_abbr,) = [a for a in sides if a != abbr]
        for r in rs:
            adv = (
                scaled(
                    estimate_advanced(r, totals[abbr], totals[opp_abbr], game_minutes=game_minutes)
                )
                if not r["is_dnp"]
                else dict.fromkeys(ADVANCED)
            )
            out.append(
                {
                    **base,
                    **r,
                    "team": nba_code(abbr),
                    "opp": nba_code(opp_abbr),
                    "is_home": sides[abbr]["homeAway"] == "home",
                    "team_score": int(sides[abbr]["score"]),
                    "opp_score": int(sides[opp_abbr]["score"]),
                    **adv,
                    **dict.fromkeys(NOT_ESTIMATED),
                }
            )
    return out


def _espn_id(athlete: dict) -> str | None:
    if athlete.get("id"):
        return str(athlete["id"])
    for link in athlete.get("links") or []:
        m = re.search(r"/id/(\d+)", link.get("href", ""))
        if m:
            return m.group(1)
    return None


def parse_injuries(report: dict) -> dict[str, dict]:
    """The league injury report, by ESPN athlete id."""
    out = {}
    for team in report.get("injuries", []):
        for i in team.get("injuries", []):
            a = i.get("athlete") or {}
            aid = _espn_id(a)
            if not aid:
                continue
            details = i.get("details") or {}
            out[aid] = {
                "name": a.get("displayName"),
                "team": nba_code((a.get("team") or {}).get("abbreviation") or "") or None,
                "status": i.get("status"),
                "injury": injury_text(details),
                "returnDate": details.get("returnDate"),
                "comment": i.get("shortComment"),
                "updated": local_date(i["date"]) if i.get("date") else None,
            }
    return out


def _get(url: str) -> dict:
    import httpx

    r = httpx.get(url, headers={"User-Agent": USER_AGENT}, timeout=30, follow_redirects=True)
    if r.status_code in (401, 403):
        # The source rule: a refusal means stop, not a workaround.
        raise SystemExit(f"ESPN refused {url} (HTTP {r.status_code}); stopping.")
    r.raise_for_status()
    return r.json()


def fetch_json(
    url: str,
    path: Path,
    *,
    get: Callable[[str], dict] = _get,
    wait: Callable[[float], object] = time.sleep,
    refresh: bool = False,
) -> dict:
    """The cached response at path, or a fresh one after a polite wait."""
    if path.exists() and not refresh:
        return json.loads(path.read_text())
    wait(DELAY)
    data = get(url)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data))
    return data


def _scoreboard(day: str, *, refresh: bool) -> dict:
    path = CACHE / "scoreboard" / f"{day}.json"
    cached = json.loads(path.read_text()) if path.exists() else None
    stale = cached is not None and not all(e["final"] for e in parse_scoreboard(cached))
    return fetch_json(f"{BASE}/scoreboard?dates={day}", path, refresh=refresh or stale)


def collect(through: date, *, refresh_schedule: bool = False) -> dict:
    """Every final game of the season under way on `through`, the games still to come, and the
    current injury report. Days after `through` are fetched once (or again with
    refresh_schedule), for the schedule."""
    today = through.strftime("%Y%m%d")
    first = _scoreboard(today, refresh=True)
    league = first["leagues"][0]
    season = league["season"]["year"] - 1
    calendar = sorted({d[:10].replace("-", "") for d in league["calendar"]})
    events: list[dict] = []
    for day in (d for d in calendar if d > today):
        events += parse_scoreboard(_scoreboard(day, refresh=refresh_schedule))
    rows: list[dict] = []
    games = 0
    for day in (d for d in calendar if d <= today):
        sb = first if day == today else _scoreboard(day, refresh=False)
        events += parse_scoreboard(sb)
        for e in parse_scoreboard(sb):
            if not e["final"] or e["type"] is None:
                continue
            summary = fetch_json(
                f"{BASE}/summary?event={e['id']}", CACHE / "summary" / f"{e['id']}.json"
            )
            game = parse_game(summary)
            if game:
                games += 1
                rows.extend(game)
    report = fetch_json(f"{BASE}/injuries", CACHE / "injuries.json", refresh=True)
    return {
        "source": SOURCE,
        "sourceUrl": BASE,
        "season": season,
        "asOf": max((r["date"] for r in rows), default=None),
        "fetchedAt": datetime.now(UTC).isoformat(timespec="seconds"),
        "injuriesUpdated": report.get("timestamp"),
        "games": games,
        "estimated": list(ADVANCED),
        "notEstimated": list(NOT_ESTIMATED),
        "rows": rows,
        "injuries": parse_injuries(report),
        "schedule": schedule(events),
    }


#: Committed: this season's results and schedule, for the standings and the forecast.
GAMES_OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "season_games.json"
#: Committed: who is out and until when, for the forecast. Facts only, not ESPN's write-ups.
INJURIES_OUT = GAMES_OUT.with_name("injuries.json")
#: Committed: which games each player played, so the forecast knows who was out on any date.
PLAYED_OUT = GAMES_OUT.with_name("season_played.json")


def injury_facts(season: dict) -> dict:
    """The injury report as committed: each player's team, status, injury and expected return,
    sorted by team and name. ESPN's comments are left out: they are its writing, not facts."""
    players = sorted(
        (
            {
                "espnId": aid,
                "name": i["name"],
                "team": i["team"],
                "status": i["status"],
                "injury": i["injury"],
                "returnDate": (i["returnDate"] or "")[:10] or None,
                "updated": i["updated"],
            }
            for aid, i in season["injuries"].items()
            if i.get("team")
        ),
        key=lambda p: (p["team"], p["name"] or ""),
    )
    updated = season.get("injuriesUpdated")
    return {
        "source": SOURCE,
        "sourceUrl": f"{BASE}/injuries",
        "season": season["season"],
        "asOf": local_date(updated) if updated else None,
        "fetchedAt": season["fetchedAt"],
        "players": players,
    }


def main(argv: list[str]) -> None:
    through = (
        date.fromisoformat(argv[argv.index("--through") + 1])
        if "--through" in argv
        else datetime.now(EASTERN).date()
    )
    season = collect(through, refresh_schedule="--refresh-schedule" in argv)
    out = CACHE / "season.json"
    out.write_text(json.dumps(season, separators=(",", ":")))
    sched = season["schedule"]
    GAMES_OUT.write_text(
        json.dumps(
            {
                "source": SOURCE,
                "sourceUrl": BASE,
                "season": season["season"],
                "asOf": season["asOf"],
                "fetchedAt": season["fetchedAt"],
                "columns": {
                    "played": ["date", "home", "away", "homeScore", "awayScore"],
                    "upcoming": ["date", "home", "away"],
                },
                **sched,
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    INJURIES_OUT.write_text(json.dumps(injury_facts(season), indent=1) + "\n")
    PLAYED_OUT.write_text(
        json.dumps(
            {
                "source": SOURCE,
                "sourceUrl": BASE,
                "season": season["season"],
                "asOf": season["asOf"],
                "note": "Game numbers are each team's results in season_games.json order, from 1.",
                **played_numbers(sched["played"], season["rows"]),
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    print(
        f"wrote {season['games']} games, {len(season['rows'])} player rows and "
        f"{len(season['injuries'])} injuries for {season['season']} through {season['asOf']} "
        f"to {out}; {len(sched['played'])} results and {len(sched['upcoming'])} games to come "
        f"to {GAMES_OUT}"
    )


if __name__ == "__main__":
    main(sys.argv[1:])
