"""How close box-score estimates of advanced stats come to the official ones.

ESPN's box scores have no advanced stats, so espn_feed.estimate_advanced computes them. This
runs the same estimates on seasons the database has official NBA advanced box scores for and
rolls both up to season lines the way profiles_export does (minute-weighted), for players with
500+ minutes. It fits espn_feed.SCALE on the two seasons before the test season, then scores the
estimates on the test season, raw and scaled. Results are in docs/data/stats-source.md.

Run: uv run python -m nba.estimate_check /path/to/nba_snapshot.duckdb [season]
"""

from __future__ import annotations

import sys
from collections import defaultdict
from statistics import correlation, mean, pstdev

from nba.espn_feed import ADVANCED, COUNTS, estimate_advanced

MIN_MINUTES = 500
QUERY = """
SELECT g.season, g.player_id, g.game_id, g.team_id,
       coalesce(g.minutes_played, 0) AS minutes, g.is_dnp,
       g.fgm, g.fga, g.fg3m, g.fg3a, g.ftm, g.fta, g.oreb, g.dreb, g.reb, g.ast, g.stl, g.blk,
       g.turnover AS tov, g.pf, g.pts, v.period,
       a.usage_percentage AS usg, a.pie, a.assist_percentage AS ast_pct,
       a.offensive_rebound_percentage AS oreb_pct, a.defensive_rebound_percentage AS dreb_pct,
       a.rebound_percentage AS reb_pct, a.turnover_ratio AS tov_ratio, a.pace
FROM v_player_games g
JOIN v_games v USING (game_id)
LEFT JOIN player_advanced_stats a ON a.player_id = g.player_id AND a.game_id = g.game_id
WHERE g.season IN (SELECT unnest(?)) AND g.game_type = 'regular' AND v.status_state = 'final'
"""


def weighted(rows: list[tuple[float | None, float]]) -> float | None:
    rows = [(v, m) for v, m in rows if v is not None]
    w = sum(m for _, m in rows)
    return sum(v * m for v, m in rows) / w if w else None


def season_pairs(games: list[dict]) -> dict[str, list[tuple[float, float]]]:
    """Per stat: (official, estimate) season lines, minute-weighted, for 500+ minute players."""
    played = [g for g in games if not g["is_dnp"] and g["minutes"] > 0]
    totals: dict[tuple, dict] = defaultdict(lambda: dict.fromkeys(COUNTS, 0))
    teams: dict[int, set] = defaultdict(set)
    for g in played:
        t = totals[(g["game_id"], g["team_id"])]
        for k in COUNTS:
            t[k] += g[k] or 0
        teams[g["game_id"]].add(g["team_id"])

    by_player: dict[tuple, list[tuple[dict, dict]]] = defaultdict(list)
    for g in played:
        others = teams[g["game_id"]] - {g["team_id"]}
        if len(others) != 1:
            continue
        (opp,) = others
        line = {k: g[k] or 0 for k in COUNTS} | {"minutes": g["minutes"]}
        est = estimate_advanced(
            line,
            totals[(g["game_id"], g["team_id"])],
            totals[(g["game_id"], opp)],
            game_minutes=48 + 5 * max(0, (g["period"] or 4) - 4),
        )
        by_player[(g["season"], g["player_id"])].append((g, est))

    out: dict[str, list[tuple[float, float]]] = {k: [] for k in ADVANCED}
    for rows in by_player.values():
        if sum(g["minutes"] for g, _ in rows) < MIN_MINUTES:
            continue
        for key in ADVANCED:
            official = weighted([(g[key], g["minutes"]) for g, _ in rows])
            estimate = weighted([(e[key], g["minutes"]) for g, e in rows])
            if official is not None and estimate is not None:
                out[key].append((official, estimate))
    return out


def fit_scale(pairs: dict[str, list[tuple[float, float]]]) -> dict[str, float]:
    """Mean official over mean estimate, per stat."""
    return {k: sum(o for o, _ in ps) / sum(e for _, e in ps) for k, ps in pairs.items() if ps}


def score(pairs: list[tuple[float, float]], scale: float = 1.0) -> dict:
    off = [o for o, _ in pairs]
    est = [e * scale for _, e in pairs]
    return {
        "players": len(pairs),
        "mae": mean(abs(o - e) for o, e in zip(off, est, strict=True)),
        "bias": mean(e - o for o, e in zip(off, est, strict=True)),
        "spread": pstdev(off),
        "r": correlation(off, est),
    }


def main(snapshot: str, test: int) -> None:
    import duckdb

    con = duckdb.connect(snapshot, read_only=True)

    def games(seasons: list[int]) -> list[dict]:
        cur = con.execute(QUERY, [seasons])
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]

    fit_on = [test - 2, test - 1]
    scale = fit_scale(season_pairs(games(fit_on)))
    held_out = season_pairs(games([test]))
    con.close()
    print(f"SCALE fitted on {fit_on}: " + ", ".join(f"{k} {v:.3f}" for k, v in scale.items()))
    print(f"Checked on {test}, players with {MIN_MINUTES}+ minutes")
    print(f"{'stat':<10}{'players':>8}{'spread':>9}  {'raw MAE':>8}{'bias':>9}  ", end="")
    print(f"{'scaled MAE':>10}{'bias':>9}{'r':>7}")
    for key, ps in held_out.items():
        raw, fixed = score(ps), score(ps, scale[key])
        print(
            f"{key:<10}{raw['players']:>8}{raw['spread']:>9.4f}  {raw['mae']:>8.4f}"
            f"{raw['bias']:>9.4f}  {fixed['mae']:>10.4f}{fixed['bias']:>9.4f}{fixed['r']:>7.3f}"
        )


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 2025)
