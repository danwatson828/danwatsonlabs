"""Who sat each game, 2016-17 to 2025-26: for the forecast's absence cost and its backtest.

Source: the NBA Analytics database snapshot (BallDontLie box scores), read-only, as in
games_export.py. The box scores list who played; before 2022-23 they don't list who was out,
so a game missed is a team game, inside the stretch a player was with the team, that he didn't
play:

- with one team all season, every game of the team's season (so an injury before his first
  game or after his last counts);
- with two or more teams, from his first to his last game with each (the trade date isn't in
  the data).

Only rotation players are kept: 12+ minutes a game when they played. Games are numbered 1, 2, ...
in each team's regular-season order (the order of data/nba/games.json), written as runs
("3-5,9"). Writes data/nba/games_missed.json.

Run: uv run python -m nba.games_missed_export /path/to/nba_snapshot.duckdb
"""

from __future__ import annotations

import hashlib
import json
import sys
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "games_missed.json"
FIRST, LAST = 2016, 2025
MIN_MPG = 12
SOURCE = "BallDontLie API box scores, via the NBA Analytics database"

GAMES_QUERY = f"""
SELECT season, game_id, CAST(game_date AS VARCHAR), home_team_abbreviation,
       visitor_team_abbreviation
FROM v_games
WHERE game_type = 'regular' AND status_state = 'final' AND season BETWEEN {FIRST} AND {LAST}
ORDER BY season, game_date, game_id
"""

APPEARANCES_QUERY = f"""
SELECT p.season, p.game_id, p.player_id,
       CASE WHEN p.team_id = g.home_team_id THEN g.home_team_abbreviation
            ELSE g.visitor_team_abbreviation END AS team,
       p.minutes_played
FROM v_player_games p JOIN v_games g USING (game_id)
WHERE g.game_type = 'regular' AND g.status_state = 'final' AND p.minutes_played > 0
  AND g.season BETWEEN {FIRST} AND {LAST}
ORDER BY p.season, p.game_id, p.player_id
"""


def runs(numbers: list[int]) -> str:
    """Sorted game numbers as runs: [3, 4, 5, 9] -> "3-5,9"."""
    out: list[str] = []
    i = 0
    while i < len(numbers):
        j = i
        while j + 1 < len(numbers) and numbers[j + 1] == numbers[j] + 1:
            j += 1
        out.append(str(numbers[i]) if i == j else f"{numbers[i]}-{numbers[j]}")
        i = j + 1
    return ",".join(out)


def by_id(kv: tuple[str, str]) -> int:
    return int(kv[0])


def build(games: list[tuple], appearances: list[tuple], min_mpg: float = MIN_MPG) -> dict:
    """games: (season, game_id, date, home, away) in date order. appearances: (season, game_id,
    player_id, team, minutes) for everyone who played."""
    number: dict[tuple, int] = {}
    count: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for season, gid, _date, home, away in games:
        for team in (home, away):
            count[season][team] += 1
            number[(gid, team)] = count[season][team]
    played: dict[tuple[int, int], dict[str, list[tuple[int, float]]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for season, gid, pid, team, minutes in appearances:
        n = number.get((gid, team))
        if n is not None:
            played[(season, pid)][team].append((n, float(minutes)))
    missed: dict[str, dict[str, dict[str, str]]] = defaultdict(lambda: defaultdict(dict))
    for (season, pid), by_team in played.items():
        for team, rows in by_team.items():
            if sum(m for _, m in rows) / len(rows) < min_mpg:
                continue
            seen = {n for n, _ in rows}
            lo, hi = (1, count[season][team]) if len(by_team) == 1 else (min(seen), max(seen))
            sat = [n for n in range(lo, hi + 1) if n not in seen]
            if sat:
                missed[str(season)][team][str(pid)] = runs(sat)
    return {
        "games": {str(s): dict(sorted(t.items())) for s, t in sorted(count.items())},
        "missed": {
            s: {t: dict(sorted(ps.items(), key=by_id)) for t, ps in sorted(ts.items())}
            for s, ts in sorted(missed.items())
        },
    }


def main(snapshot: str) -> None:
    import duckdb

    con = duckdb.connect(snapshot, read_only=True)
    games = con.execute(GAMES_QUERY).fetchall()
    appearances = con.execute(APPEARANCES_QUERY).fetchall()
    con.close()
    with open(snapshot, "rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    data = {
        "source": SOURCE,
        "exportedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "snapshotSha256": sha,
        "seasons": [FIRST, LAST],
        "minMpg": MIN_MPG,
        "note": "Game numbers are each team's regular-season games in date order, from 1.",
        **build(games, appearances),
    }
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    rows = sum(len(ps) for ts in data["missed"].values() for ps in ts.values())
    print(f"Wrote {rows} player-team-seasons with games missed to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1])
