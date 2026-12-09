"""Real-game reference numbers for Game to 11's calibration checks (model spec, section 6).

The engine's calibration tests (packages/gameto11-engine/src/calibration.test.ts) compare the
model with these. Everything here comes from the same database and the same windows as the
player export, so a player's "real" numbers and his ratings describe the same seasons.

- efgZ: effective field-goal % against peers in the same seasons (z), over the window (C2).
  Points per shot from the field: the game has no free throws, so true shooting would credit
  (or dock) a player for something that can't happen in it. tsZ is kept for comparison.
- tovZ: turnover ratio against peers (z), only where turnovers were recorded in at least half
  the window's games (C5).
- blockPerInch: how much a player's blocks per 36 rise with each inch of height, against
  peers in the same season, as a share of the average (C4).
- avgBody: the average body for each era and position, from the exported profiles: the
  "average defender of the same era and position" C2, C3 and C5 play against.

Run after the export:
    cd pipelines && uv run python -m nba.gameto11_reference <snapshot.duckdb>
"""

from __future__ import annotations

import hashlib
import json
import sys
from collections import defaultdict
from pathlib import Path

from nba.gameto11_export import (
    DATA,
    SOURCE,
    add_context_z,
    add_z_scores,
    fill_bios,
    is_peer,
    normalize_season,
    peak_window,
    prepare,
    qualifying,
    season_query,
    weighted_mean_sd,
)

#: A season's true shooting counts only when shots and free throws were recorded this fully.
TS_COVERAGE = 0.9
#: A window's turnover ratio counts only when turnovers were recorded in this share of games.
TOV_COVERAGE = 0.5
#: Block rates count from the season blocks were first recorded for everyone.
BLOCKS_FROM = 1973


def ts(s: dict) -> float | None:
    if s["g_fga"] < TS_COVERAGE * s["g"] or s["g_fta"] < TS_COVERAGE * s["g"]:
        return None
    den = 2 * ((s["fga"] or 0) + 0.44 * (s["fta"] or 0))
    return s["pts"] / den if den > 0 else None


def efg(s: dict) -> float | None:
    fga = s["fga"] or 0
    return ((s["fgm_fga"] or 0) + 0.5 * (s["fg3m_fga"] or 0)) / fga if fga > 0 else None


def add_shooting_z(seasons: list[dict]) -> None:
    """True shooting and effective FG% z within each season, against peers, weighted by shots."""
    by_season: dict[int, list[dict]] = defaultdict(list)
    for s in seasons:
        s["ts"], s["efg"] = ts(s), efg(s)
        by_season[s["season"]].append(s)
    for group in by_season.values():
        for stat in ("ts", "efg"):
            ms = weighted_mean_sd([(s[stat], s["fga"]) for s in group if s[stat] and is_peer(s)])
            if ms:
                for s in group:
                    if s[stat] is not None:
                        s[f"{stat}_z"] = (s[stat] - ms[0]) / ms[1]


def block_per_inch(seasons: list[dict]) -> dict:
    """Slope of blocks per 36 on height among peers, within season, as a share of the mean."""
    xs, ys = [], []
    for season in sorted({s["season"] for s in seasons if s["season"] >= BLOCKS_FROM}):
        group = [
            s
            for s in seasons
            if s["season"] == season and is_peer(s) and s["rates"]["blk"] and s["height"]
        ]
        if len(group) < 30:
            continue
        mh = sum(s["height"] for s in group) / len(group)
        mb = sum(s["rates"]["blk"][0] for s in group) / len(group)
        for s in group:
            xs.append(s["height"] - mh)
            ys.append(s["rates"]["blk"][0] - mb)
    slope = sum(x * y for x, y in zip(xs, ys, strict=True)) / sum(x * x for x in xs)
    mean = sum(s["rates"]["blk"][0] for s in seasons if is_peer(s) and s["rates"]["blk"]) / sum(
        1 for s in seasons if is_peer(s) and s["rates"]["blk"]
    )
    return {"perInch": round(slope / mean, 4), "seasons": len(xs), "from": BLOCKS_FROM}


def shot_weighted(ws: list[dict], key: str) -> float | None:
    shots = [(s[key], s["fga"]) for s in ws if key in s and s["fga"]]
    return round(sum(z * w for z, w in shots) / sum(w for _, w in shots), 3) if shots else None


def window_ref(ws: list[dict]) -> dict:
    g = sum(s["g"] for s in ws)
    tov_games = sum(s["g_tov"] or 0 for s in ws)
    tov = [(s["z"]["tov_ratio"], s["g_tov"]) for s in ws if "tov_ratio" in s["z"]]
    tov_z = (
        sum(z * w for z, w in tov) / sum(w for _, w in tov)
        if tov and tov_games >= TOV_COVERAGE * g
        else None
    )
    return {
        "efgZ": shot_weighted(ws, "efg_z"),
        "tsZ": shot_weighted(ws, "ts_z"),
        "tovZ": None if tov_z is None else round(tov_z, 3),
    }


def average_bodies(players_dir: Path) -> dict:
    """Mean body by era and position (G, F or C, by the first letter), over both windows."""
    sums: dict[tuple[str, str], dict[str, float]] = defaultdict(lambda: defaultdict(float))
    counts: dict[tuple[str, str], int] = defaultdict(int)
    for f in sorted(players_dir.glob("*.json")):
        p = json.loads(f.read_text())
        if p["featured"]:
            continue  # curated athletic scores would tilt the average
        for window in ("peak", "career"):
            key = (p[window]["era"], p["position"][0])
            counts[key] += 1
            for k, v in p["body"].items():
                sums[key][k] += v["v"]
    out: dict[str, dict] = defaultdict(dict)
    for (era, pos), total in sorted(sums.items()):
        out[era][pos] = {k: round(v / counts[(era, pos)], 1) for k, v in total.items()}
    return out


def reference(con, players_dir: Path, snapshot_hash: str) -> dict:
    cur = con.execute(season_query())
    cols = [d[0] for d in cur.description]
    seasons = [normalize_season(dict(zip(cols, r, strict=True))) for r in cur.fetchall()]
    ids = sorted({s["player_id"] for s in seasons})
    cur = con.execute(
        "SELECT player_id, full_name, position, height_inches, weight_lbs, jersey_number"
        " FROM v_players WHERE player_id IN (SELECT unnest(?))",
        [ids],
    )
    cols = [d[0] for d in cur.description]
    bios = fill_bios([dict(zip(cols, r, strict=True)) for r in cur.fetchall()])
    seasons = [s for s in seasons if s["player_id"] in bios]
    prepare(seasons, bios)
    add_context_z(seasons)
    add_z_scores(seasons)
    add_shooting_z(seasons)

    season_max: dict[int, int] = defaultdict(int)
    by_player: dict[int, list[dict]] = defaultdict(list)
    for s in seasons:
        season_max[s["season"]] = max(season_max[s["season"]], s["g"])
        by_player[s["player_id"]].append(s)

    players = {}
    for f in sorted(players_dir.glob("*.json")):
        p = json.loads(f.read_text())
        q = qualifying(by_player[p["dbPlayerId"]], season_max)
        peak = peak_window(q)
        if [peak[0]["season"], peak[-1]["season"]] != p["peak"]["seasons"]:
            raise SystemExit(f"{p['slug']}: peak window differs from the export; re-run it first")
        players[p["slug"]] = {"peak": window_ref(peak), "career": window_ref(q)}
    return {
        "source": SOURCE,
        "snapshotSha256": snapshot_hash,
        "blockPerInch": block_per_inch(seasons),
        "avgBody": average_bodies(players_dir),
        "players": players,
    }


def main(snapshot: str) -> None:
    import duckdb

    digest = hashlib.sha256(Path(snapshot).read_bytes()).hexdigest()
    con = duckdb.connect(snapshot, read_only=True)
    ref = reference(con, DATA / "players", digest)
    (DATA / "calibration.json").write_text(json.dumps(ref, separators=(",", ":")) + "\n")
    print(f"{len(ref['players'])} players, blocks per inch {ref['blockPerInch']}")


if __name__ == "__main__":
    main(sys.argv[1])
