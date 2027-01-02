"""Does the public impact rating add anything to our Game Score projections?

Three tests (docs/evals/impact-v0.md), both on finished seasons:
1. Before the season: each team's net rating from its roster and last season, 2012-13 to 2025-26,
   each season fitted only on the ones before it.
2. During the season: how teams play the rest of the way, from their results so far and both.
3. Game by game: what it costs a team when players sit, 2016-17 to 2025-26, 10-fold.

The ratings use NBA ids and our history uses BallDontLie's, so players are matched by how many
possessions they played in every season (match_players). Names are used only where both are known.

Run: pnpm --filter @dwl/trades exec tsx --conditions=react-server \
         scripts/export-rosters.ts ROSTERS.json
     uv run python -m nba.impact_check FOLDER ROSTERS.json
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import polars as pl
from scipy import sparse
from scipy.optimize import linear_sum_assignment
from scipy.sparse.linalg import lsqr

DATA = Path(__file__).resolve().parents[2] / "data" / "nba"
FIRST, LAST = 2006, 2025
TEST_FROM = 2012
ABSENCES = range(2016, LAST + 1)
#: Left out during the season: 66 games in 2011-12, stopped in 2019-20, 72 in 2020-21.
SHORT = (2011, 2019, 2020)
CHECKPOINTS = (10, 20, 30, 41, 60)
#: A bench player anyone can sign, in points per 100 possessions. Also used for unrated players.
REPLACEMENT = -2.0
#: Minutes a game for a player with no projected minutes (rookies).
ROOKIE_MPG = 12
SEED = 2026


def name_key(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z ]", "", s).strip()
    return re.sub(r" (jr|sr|ii|iii|iv)$", "", s).replace(" ", "")


def parse_runs(runs: str) -> set[int]:
    """ "3-5,9" -> {3, 4, 5, 9}."""
    out: set[int] = set()
    for part in filter(None, runs.split(",")):
        a, *b = map(int, part.split("-"))
        out |= set(range(a, (b[0] if b else a) + 1))
    return out


def match_players(ours: np.ndarray, theirs: np.ndarray, fixed: dict[int, int]) -> dict[int, int]:
    """Row of ours -> row of theirs, by possessions in each season (the columns).

    One to one, keeping the total gap smallest. A match is kept only if the gap is under 12% of
    the player's possessions and the next candidate is more than twice as far off.
    """
    gap = np.array([np.abs(theirs - row).sum(1) for row in ours])
    cost = gap.copy()
    for i, j in fixed.items():
        cost[i, :] = 1e9
        cost[:, j] = 1e9
    for i, j in fixed.items():
        cost[i, j] = 0
    out = {}
    for i, j in zip(*linear_sum_assignment(cost), strict=True):
        runner_up = np.partition(cost[i], 1)[1]
        near = gap[i, j] < 0.12 * max(ours[i].sum(), 1) and runner_up > 2 * gap[i, j]
        if i in fixed or near:
            out[int(i)] = int(j)
    return out


def ratings(folder: Path, season: int) -> pl.DataFrame:
    return pl.read_parquet(folder / f"nba_current_impact_{season + 1}.parquet")


def ids(folder: Path, teams: list[dict]) -> tuple[dict[str, int], dict]:
    """Our player id -> NBA id, and how the matching did on players whose NBA id is known."""
    seasons = list(range(FIRST, LAST + 1))
    played = pl.concat(
        ratings(folder, y)
        .sort("as_of")
        .group_by("player_id")
        .last()
        .select("player_id", "off_poss", season=pl.lit(y))
        for y in seasons
    ).filter(pl.col("off_poss") > 0)
    nba = sorted(played["player_id"].unique().to_list())
    at = {p: i for i, p in enumerate(nba)}
    theirs = np.zeros((len(nba), len(seasons)))
    for p, n, y in played.iter_rows():
        theirs[at[p], y - FIRST] = n

    pace = {(t["season"], t["abbreviation"]): t["pace"] for t in teams}
    history = [
        p
        for p in json.loads((DATA / "player_seasons.json").read_text())["players"]
        if any(FIRST <= s["season"] <= LAST and s["min"] > 0 for s in p["seasons"])
    ]
    ours = np.zeros((len(history), len(seasons)))
    for i, p in enumerate(history):
        for s in p["seasons"]:
            if FIRST <= s["season"] <= LAST:
                per = pace.get((s["season"], s["team"]), 98)
                ours[i, s["season"] - FIRST] = s["min"] * per / 48

    books = json.loads((DATA / "contract_years.json").read_text())["players"]
    known = {name_key(p["name"]): int(p["nbaId"]) for p in books if p.get("nbaId")}
    # Only players seen since 2024-25: an old player can share a name with a current one.
    fixed = {
        i: at[known[name_key(p["name"])]]
        for i, p in enumerate(history)
        if p["seasons"][-1]["season"] >= LAST - 1 and known.get(name_key(p["name"])) in at
    }
    hide = np.random.default_rng(SEED).permutation(list(fixed))[: len(fixed) // 2]
    trial = match_players(ours, theirs, {i: j for i, j in fixed.items() if i not in set(hide)})
    got = [int(i) for i in hide if int(i) in trial]
    final = match_players(ours, theirs, fixed)
    return {str(history[i]["id"]): nba[j] for i, j in final.items()}, {
        "hidden": len(hide),
        "matched": len(got),
        "right": sum(trial[i] == fixed[i] for i in got),
        "minutesCovered": round(float(sum(ours[i].sum() for i in final) / ours.sum()), 3),
    }


def team_rating(players: list[dict]) -> float:
    """Points per 100 possessions from projected minutes, best players by Game Score first."""
    left, total = 240.0, 0.0
    for p in sorted(players, key=lambda p: -(p["mpg"] or ROOKIE_MPG)):
        m = min(left, p["mpg"] or ROOKIE_MPG)
        left -= m
        total += m / 48 * p["impact"]
    return total + left / 48 * REPLACEMENT


def absence_strength(players: list[dict]) -> float:
    """The ten highest-minute players, minutes stretched to fill 240 with at most 38 each."""
    top = sorted(players, key=lambda p: -(p["mpg"] or ROOKIE_MPG))[:10]
    if not top:
        return 5 * REPLACEMENT
    m = np.array([p["mpg"] or ROOKIE_MPG for p in top], float)
    for _ in range(6):
        m = np.minimum(m * 240 / m.sum(), 38)
    return float((m * [p["impact"] for p in top]).sum() + (240 - m.sum()) * REPLACEMENT) / 48


def preseason(seasons: np.ndarray, x: np.ndarray, net: np.ndarray) -> list[dict]:
    """x: our top-8 sum, last season's net rating, the impact roster rating."""
    models = {
        "Our projections and last season (in use)": [0, 1],
        "Impact ratings and last season": [2, 1],
        "All three": [0, 1, 2],
    }
    tested = range(TEST_FROM, LAST + 1)
    miss = {}
    for name, cols in models.items():
        e = np.zeros(len(net))
        for s in tested:
            tr, te = seasons < s, seasons == s
            b = np.linalg.lstsq(np.c_[np.ones(tr.sum()), x[tr][:, cols]], net[tr], rcond=None)[0]
            e[te] = np.abs(np.c_[np.ones(te.sum()), x[te][:, cols]] @ b - net[te])
        miss[name] = np.array([e[seasons == s].mean() for s in tested])
    base = next(iter(miss.values()))
    rng = np.random.default_rng(SEED)
    out = []
    for name, m in miss.items():
        d = m - base
        draws = rng.choice(d, (10000, len(d))).mean(1)
        out.append(
            {
                "model": name,
                "miss": round(float(m.mean()), 3),
                "gap": round(float(d.mean()), 3),
                "low": round(float(np.quantile(draws, 0.05)), 3),
                "high": round(float(np.quantile(draws, 0.95)), 3),
                "seasonsBetter": int((d < 0).sum()),
                "seasons": len(d),
            }
        )
    return out


def margins(games: list[list], teams: list[str]) -> np.ndarray:
    """Each team's average margin adjusted for opponents and home edge, by least squares."""
    at = {t: i for i, t in enumerate(teams)}
    k = len(teams)
    a, y = np.zeros((len(games) + 1, k + 1)), np.zeros(len(games) + 1)
    for i, (_, h, v, hs, vs) in enumerate(games):
        a[i, at[h]], a[i, at[v]], a[i, k] = 1, -1, 1
        y[i] = hs - vs
    a[-1, :k] = 1  # ratings average zero
    return np.linalg.lstsq(a, y, rcond=None)[0][:k]


def in_season(rows: dict[int, np.ndarray]) -> list[dict]:
    """Rows by checkpoint: season, results so far, our top 8, last season, impact, the rest."""
    out = []
    rng = np.random.default_rng(SEED)
    for at, a in rows.items():
        season, rest = a[:, 0], a[:, 5]
        tested = [s for s in sorted(set(season)) if s >= TEST_FROM]
        miss = []
        for cols in ([1, 2, 3], [1, 2, 3, 4]):
            by = []
            for s in tested:
                tr, te = season < s, season == s
                x = np.c_[np.ones(len(a)), a[:, cols]]
                b = np.linalg.lstsq(x[tr], rest[tr], rcond=None)[0]
                by.append(np.abs(x[te] @ b - rest[te]).mean())
            miss.append(np.array(by))
        d = miss[1] - miss[0]
        draws = rng.choice(d, (10000, len(d))).mean(1)
        out.append(
            {
                "games": at,
                "without": round(float(miss[0].mean()), 3),
                "with": round(float(miss[1].mean()), 3),
                "gap": round(float(d.mean()), 3),
                "low": round(float(np.quantile(draws, 0.05)), 3),
                "high": round(float(np.quantile(draws, 0.95)), 3),
                "seasonsBetter": int((d < 0).sum()),
                "seasons": len(d),
            }
        )
    return out


def absences(
    home: np.ndarray, away: np.ndarray, season: np.ndarray, margin: np.ndarray, lost: np.ndarray
) -> list[dict]:
    """Game margins from team ratings, home edge and what each side lost to players out."""
    n, teams = len(margin), int(max(home.max(), away.max())) + 1
    r = np.arange(n)
    sides = sparse.csr_matrix(
        (np.r_[np.ones(n), -np.ones(n)], (np.r_[r, r], np.r_[home, away])), shape=(n, teams)
    )
    fold = np.random.default_rng(SEED).integers(0, 10, n)
    models = {
        "Nobody sits": [],
        "Our projections (in use)": [0],
        "Impact ratings": [1],
        "Both": [0, 1],
    }
    sq = {}
    for name, cols in models.items():
        x = sparse.hstack([sides, np.ones((n, 1)), lost[:, cols]]).tocsr()
        # A light pull toward average, so a fold's missing games don't swing a rating.
        pull = sparse.diags(np.r_[np.full(teams, 1.5), np.zeros(x.shape[1] - teams)])
        e = np.zeros(n)
        for f in range(10):
            tr = fold != f
            a = sparse.vstack([x[tr], pull])
            b = lsqr(a, np.r_[margin[tr], np.zeros(x.shape[1])], atol=1e-10, btol=1e-10)[0]
            e[~tr] = margin[~tr] - x[~tr] @ b
        sq[name] = e**2
    base = sq["Our projections (in use)"]
    out = []
    for name, s in sq.items():
        d = s - base
        by = [float(d[season == y].mean()) for y in sorted(set(season))]
        out.append(
            {
                "model": name,
                "miss": round(float(np.sqrt(s.mean())), 3),
                "gap": round(float(d.mean()), 2),
                "pm": round(float(1.645 * d.std() / np.sqrt(n)), 2),
                "seasonsBetter": sum(v < 0 for v in by),
                "seasons": len(by),
            }
        )
    return out


def main(folder: str, rosters_file: str) -> int:
    path = Path(folder)
    teams = json.loads((DATA / "team_seasons.json").read_text())["teams"]
    dump = json.loads(Path(rosters_file).read_text())
    nba, matching = ids(path, teams)
    strength = {(p["season"], p["code"]): p["strength"] for p in dump["points"]}
    franchise = {(t["season"], t["abbreviation"]): t["id"] for t in teams}
    net = {(t["season"], t["id"]): t["netRating"] for t in teams}

    rosters: dict[int, dict[str, list[dict]]] = {}
    for season, by_team in dump["rosters"]:
        if season < FIRST:
            continue
        rows = ratings(path, season)
        first = rows.filter(pl.col("as_of") == rows["as_of"].min())
        rated = dict(first.select("player_id", "current_impact").iter_rows())
        rosters[season] = {
            code: [{**p, "impact": rated.get(nba.get(p["key"]), REPLACEMENT)} for p in players]
            for code, players in by_team
        }

    rows = [
        (s, strength[s, c], net[s - 1, franchise[s, c]], team_rating(ps), net[s, franchise[s, c]])
        for s, by_team in rosters.items()
        for c, ps in by_team.items()
        if (s, c) in strength
    ]
    a = np.array(rows, float)
    for s in set(a[:, 0]):
        a[a[:, 0] == s, 3] -= a[a[:, 0] == s, 3].mean()
    before = preseason(a[:, 0], a[:, 1:4], a[:, 4])

    games = json.loads((DATA / "games.json").read_text())["seasons"]
    during: dict[int, list] = {at: [] for at in CHECKPOINTS}
    for s, by_team in rosters.items():
        if s in SHORT:
            continue
        rows = ratings(path, s)
        dates = sorted(rows["as_of"].unique())
        codes = sorted(by_team)
        for at in CHECKPOINTS:
            cut = at * len(codes) // 2
            before_cut, after = games[str(s)][:cut], games[str(s)][cut:]
            day = dt.date.fromisoformat(before_cut[-1][0])
            now = rows.filter(pl.col("as_of") == max(d for d in dates if d <= day))
            rated = dict(now.select("player_id", "current_impact").iter_rows())
            impact = np.array(
                [
                    team_rating(
                        [
                            {**p, "impact": rated.get(nba.get(p["key"]), REPLACEMENT)}
                            for p in by_team[c]
                        ]
                    )
                    for c in codes
                ]
            )
            impact -= impact.mean()
            so_far, rest = margins(before_cut, codes), margins(after, codes)
            during[at] += [
                (s, so_far[i], strength[s, c], net[s - 1, franchise[s, c]], impact[i], rest[i])
                for i, c in enumerate(codes)
            ]
    season_under_way = in_season({at: np.array(v, float) for at, v in during.items()})

    missed = json.loads((DATA / "games_missed.json").read_text())["missed"]
    code: dict[tuple[int, str], int] = {}
    played = []
    for s in ABSENCES:
        sat = {
            (c, p["key"]): parse_runs(missed[str(s)].get(c, {}).get(p["key"], ""))
            for c, ps in rosters[s].items()
            for p in ps
        }
        count: dict[str, int] = {}

        def lost(team: str, n: int, s: int = s, sat: dict = sat) -> np.ndarray:
            ps = rosters[s][team]
            there = [p for p in ps if n not in sat[team, p["key"]]]
            top8 = [sum(sorted((p["gs"] for p in q), reverse=True)[:8]) for q in (ps, there)]
            return np.array(
                [top8[0] - top8[1], absence_strength(ps) - absence_strength(there)], float
            )

        for _, h, v, hs, vs in games[str(s)]:
            for t in (h, v):
                count[t] = count.get(t, 0) + 1
                code.setdefault((s, t), len(code))
            gone = lost(h, count[h]) - lost(v, count[v])
            played.append((code[s, h], code[s, v], s, hs - vs, *gone))
    g = np.array(played, float)
    sitting = absences(g[:, 0].astype(int), g[:, 1].astype(int), g[:, 2], g[:, 3], g[:, 4:])

    out = {
        "matching": matching,
        "teamSeasons": int((a[:, 0] >= TEST_FROM).sum()),
        "preseason": before,
        "inSeason": season_under_way,
        "games": len(g),
        "absences": sitting,
    }
    (DATA / "impact_check.json").write_text(json.dumps(out, indent=2) + "\n")
    print(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
