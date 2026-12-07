# NBA stats data source

For v2 player evaluation and projections. Spec: [PRD](../prd/nba-trade-machine.md). Method: [projections plan](../methods/nba-projections-plan.md). Status: **in use** for player stats, from 2026-12-05. See [In use](#in-use).

## Needed

Player-season totals and per-possession rates, minutes, games, age, position and height, and team possessions and point margin, for about the last 15 seasons. Play-by-play and lineup data are out of scope for v2.

## Candidates (checked 2026-12-04)

| Source                                                        | robots.txt                                                                                                                                                                                            | Terms        | Notes                                                                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------- |
| Basketball-Reference (player, team and season pages)          | Readable. For all agents: `Crawl-delay: 3`; disallows `*/gamelog/`, `*/splits/`, `*/on-off/`, `*/lineups/`, `*/shooting/`, `/play-index/*.cgi?*`. Blocks `GPTBot` and `AhrefsBot` from the whole site | Not reviewed | Season-level pages aren't disallowed. Sports Reference publishes its own bot-traffic rules; read them before use |
| NBA.com stats (`stats.nba.com`)                               | `stats.nba.com/robots.txt` returns 404 (no file). `www.nba.com/robots.txt` disallows `/api/*`                                                                                                         | Not reviewed | The stats endpoints aren't a documented public API. No file is not a yes; terms decide                           |
| `cdn.nba.com`                                                 | 403 Access Denied                                                                                                                                                                                     | Not reviewed | Treated as disallowed                                                                                            |
| Dan's NBA Analytics database (80 seasons, 1946-47 to 2025-26) | n/a                                                                                                                                                                                                   | See below    | Ingests box scores from the BallDontLie API with Dan's API key. **Chosen**                                       |

## In use

- **Source:** box scores from the [BallDontLie API](https://api.balldontlie.io/v1), ingested by Dan's NBA Analytics project (`ingest.py`, paced and retrying, with his own API key). Upstream confirmed from that project's code on 2026-12-05.
- **Decision:** on 2026-12-05 Dan approved using this data in the public app. BallDontLie's terms weren't read for this repo; that's his call as the key holder.
- **What's committed:** `data/nba/player_seasons.json`, regular-season totals per player for 2023-24 to 2025-26 (players with 100+ minutes in some season), with the source, the last game date (`asOf`), the export date and the snapshot's SHA-256. No game-level rows.
- **How:** `cd pipelines && uv run python -m nba.stats_export <path to nba_snapshot.duckdb>`. It opens the snapshot read-only. Tests: `pipelines/tests/test_nba_stats_export.py`.
- **Not in the data:** birth dates (so no age curve), salaries, possessions.
- **Team export:** `uv run python -m nba.team_export <snapshot>` writes `data/nba/team_seasons.json`: record, margin, estimated pace and ratings per team-season. It stops unless each season has 30 teams and 2,460 team-games.
- **Profile export:** `uv run python -m nba.profiles_export <snapshot>` writes `data/nba/player_profiles.json` for the player pages: bio (height, weight, draft, college, country), a line per season for the regular season and the playoffs since 1996-97 with every box score total and minute-weighted advanced stats, on/off and with/without margins, missed stretches and the last 10 games. Still season-level except the last 10 games.
  - **On/off** comes from box score plus-minus: off-court margin = team's final margin − his plus-minus, over the game's minutes (48 + 5 per overtime) minus his. It's left out when plus-minus is missing in more than 20% of his games (all seasons before 2019-20, and most of 2023-24).
  - **Missed stretches** are runs of 3+ straight team games he sat while on the roster, from 2022-23 on (earlier box scores leave out most DNP rows). The source records no reasons, so the app says "reason not recorded": injury, rest and coach's decision all look the same.
- **Check: player points vs final score.** They match in every game of 2024-25 and 2025-26, and in all but 11 games of 2023-24 (the count is kept in the file as `boxScoreMismatches`). Minutes aren't checked yet.

## Before adding another source

1. Dan reads the terms for the chosen source and records here what they allow (automated access, storage, showing derived numbers in a public app), with the date.
2. If a source refuses or the terms say no, it's dropped. No browser automation or other workarounds.
3. Same handling as contracts: raw pages local and git-ignored, normalized facts committed with an `as_of` date, one request at a time at or above the crawl delay.
4. Checks: team totals from player rows match the team's own totals; minutes sum to the team's minutes for each season.
