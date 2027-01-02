"""Rate the players in Unrivaled's one-on-one tournaments the way Game to 11 rates everyone.

    uv run python -m nba.one_on_one

Season stats, height and weight come from ESPN's WNBA feed (cached, as in nba.espn_feed). Each
event uses only seasons finished before it. Writes data/gameto11/real/players.json; the games are
in data/gameto11/real/games.csv. Scored in packages/gameto11-engine/src/real-games.test.ts.
Rules for judging it: docs/evals/gameto11-real-games-v0.md
"""

import csv
import json
import re
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

from nba import gameto11_export as g11
from nba.espn_feed import CACHE, fetch_json

API = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/wnba"
REAL = g11.DATA / "real"
SEASONS = {2025: (2024,), 2026: (2024, 2025)}  # event: WNBA seasons finished before it
# The engine measures athletic ratings from an NBA body. Sizes are moved by the gap between the
# leagues' averages, so an average WNBA player counts as average. Every edge is a difference, so
# the shift itself changes nothing else.
NBA_HEIGHT, NBA_WEIGHT = 78, 215


def _folder():
    return CACHE.parent / "espn-wnba"


def players(season: int) -> list[dict]:
    url = f"{API}/statistics/byathlete?season={season}&seasontype=2&limit=400&isqualified=false"
    found = fetch_json(url, _folder() / f"season-{season}.json")
    if found["pagination"]["pages"] != 1:
        raise SystemExit("more than one page of players")
    return [a["athlete"] for a in found["athletes"]]


def _pair(text: str) -> tuple[float, float]:
    made, tried = text.split("-")
    return float(made), float(tried)


def season_sums(stats: dict, season: int) -> dict | None:
    """One player's season from ESPN's totals, in the shape the export's ratings expect."""
    line = {}
    for category in stats.get("categories", []):
        if category["name"] not in ("averages", "totals"):
            continue
        rows = [r for r in category["statistics"] if r["season"]["year"] == season]
        if not rows:
            return None
        # A traded player has a row for each team and one for the season, which has the most games.
        row = max(rows, key=lambda r: float(r["stats"][0].replace(",", "")))
        line[category["name"]] = dict(zip(category["names"], row["stats"], strict=True))
    if len(line) != 2:
        return None
    t = {k: v.replace(",", "") for k, v in line["totals"].items()}
    games = float(line["averages"]["gamesPlayed"])
    fgm, fga = _pair(t["fieldGoalsMade-fieldGoalsAttempted"])
    fg3m, fg3a = _pair(t["threePointFieldGoalsMade-threePointFieldGoalsAttempted"])
    ftm, fta = _pair(t["freeThrowsMade-freeThrowsAttempted"])
    plain = {
        "pts": float(t["points"]), "reb": float(t["totalRebounds"]), "ast": float(t["assists"]),
        "pf": float(t["fouls"]), "oreb": float(t["offensiveRebounds"]),
        "dreb": float(t["defensiveRebounds"]), "stl": float(t["steals"]),
        "blk": float(t["blocks"]), "tov": float(t["turnovers"]), "usage": fga + 0.44 * fta,
    }  # fmt: skip
    minutes = games * float(line["averages"]["avgMinutes"])
    out = {
        "season": season, "g": games, "min": minutes, "g_min": games, **plain,
        "fgm_fga": fgm, "fga": fga, "ftm_fta": ftm, "fta": fta, "fta_fga": fta,
        "fg3m": fg3m, "fg3a": fg3a, "fg3m_fga": fg3m, "fg3a_fga": fg3a,
        "tov_den": fga + 0.44 * fta + plain["ast"] + plain["tov"],
        "g_fga": games, "g_fg3a": games,
    }  # fmt: skip
    for stat in plain:
        out |= {f"g_{stat}": games, f"{stat}_m": plain[stat], f"min_{stat}": minutes}
        out[f"g_m_{stat}"] = games
    return out if games and minutes else None


def size(bio: dict) -> tuple[float | None, float | None]:
    feet = re.match(r"(\d+)' (\d+)", bio.get("displayHeight") or "")
    pounds = re.match(r"(\d+)", bio.get("displayWeight") or "")
    return (
        12 * int(feet[1]) + int(feet[2]) if feet else None,
        float(pounds[1]) if pounds else None,
    )


class Recorded:
    """Every WNBA stat here is recorded, so a thin one is pulled toward the league average."""

    def predict(self, season: dict, stat: str) -> tuple[float, float]:
        return (0.0, 1.0)


def load() -> tuple[list[dict], dict[str, dict]]:
    ids = {a["id"]: a for s in sorted({s for v in SEASONS.values() for s in v}) for a in players(s)}
    folder = _folder()

    def one(pid: str) -> tuple[dict, dict]:
        stats = fetch_json(f"{API}/athletes/{pid}/stats?seasontype=2", folder / f"{pid}-stats.json")
        return stats, fetch_json(f"{API}/athletes/{pid}", folder / f"{pid}.json")["athlete"]

    with ThreadPoolExecutor(3) as pool:
        found = dict(zip(ids, pool.map(one, ids), strict=True))
    seasons, bios = [], {}
    for pid, (stats, bio) in found.items():
        height, weight = size(bio)
        bios[pid] = {
            "player_id": pid, "name": bio["displayName"], "height": height, "weight": weight,
            "position": (bio.get("position") or {}).get("abbreviation"),
            "jersey": None, "height_est": not height, "weight_est": not weight,
        }  # fmt: skip
        for year in {s for v in SEASONS.values() for s in v}:
            if line := season_sums(stats, year):
                seasons.append({"player_id": pid, **line})
    return seasons, bios


def build() -> dict:
    seasons, bios = load()
    for key, usual in (("height", NBA_HEIGHT), ("weight", NBA_WEIGHT)):
        have = [b[key] for b in bios.values() if b[key]]
        mean = sum(have) / len(have)
        for b in bios.values():
            b[f"listed_{key}"] = b[key]
            b[key] = round((b[key] or mean) + usual - mean, 1)
    g11.prepare(seasons, bios)
    _, _, fit = g11.add_z_scores(seasons)
    most = {y: max(s["g"] for s in seasons if s["season"] == y) for y in {2024, 2025}}
    out = {}
    with (REAL / "games.csv").open() as file:
        games = list(csv.DictReader(file))
    for event, allowed in SEASONS.items():
        by_player = defaultdict(list)
        for s in seasons:
            if s["season"] in allowed:
                by_player[s["player_id"]].append(s)
        profiles = []
        for pid, own in by_player.items():
            # Heights are moved to the NBA's scale above, so its position rule applies as it is.
            p = g11.build_profile(
                bios[pid], own, {s["season"]: Counter() for s in own}, g11.base_slug(
                    bios[pid]["name"]
                ), None, Recorded(), fit, most, [],
            )  # fmt: skip
            p["asOf"] = f"{event}-02-01"
            p["listed"] = {k: bios[pid][f"listed_{k}"] for k in ("height", "weight")}
            p["minutes"] = round(sum(s["min"] for s in own))
            p["gameScoreZ"] = round(
                sum(s["z"]["gmsc"] * s["min"] for s in own if "gmsc" in s["z"])
                / sum(s["min"] for s in own), 2,
            )  # fmt: skip
            profiles.append(p)
        opponents, fields = g11.usual_opponents(profiles), g11.league_bodies(profiles)
        for p in profiles:
            w = p["career"]
            w["opponent"] = opponents[(w["era"], p["position"][0])]
            w["field"] = fields[w["era"]]
            p["peak"] = w
        named = {p["name"]: p for p in profiles}
        need = {g[side] for g in games if int(g["event"]) == event for side in ("winner", "loser")}
        if missing := sorted(need - set(named)):
            raise SystemExit(f"{event}: no stats for {missing}")
        out[str(event)] = {name: named[name] for name in sorted(need)}
    return out


if __name__ == "__main__":
    REAL.mkdir(exist_ok=True)
    found = build()
    (REAL / "players.json").write_text(json.dumps(found, separators=(",", ":")) + "\n")
    for event, people in found.items():
        print(event, len(people))
        for name, p in sorted(people.items(), key=lambda x: -x[1]["gameScoreZ"]):
            print(f"  {name:22} {p['position']:3} {p['listed']} {p['minutes']:5} {p['gameScoreZ']}")
