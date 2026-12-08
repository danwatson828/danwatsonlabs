# NBA stats data source

For v2 player evaluation and projections. Spec: [PRD](../prd/nba-trade-machine.md). Method: [projections plan](../methods/nba-projections-plan.md). Status: **in use** for player stats, from 2026-12-05. See [In use](#in-use).

## Needed

Player-season totals and per-possession rates, minutes, games, age, position and height, and team possessions and point margin, for about the last 15 seasons. Play-by-play and lineup data are out of scope for v2.

## Candidates (checked 2026-12-04)

| Source                                                        | robots.txt                                                                                                                                                                                            | Terms        | Notes                                                                                                                                           |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Basketball-Reference (player, team and season pages)          | Readable. For all agents: `Crawl-delay: 3`; disallows `*/gamelog/`, `*/splits/`, `*/on-off/`, `*/lineups/`, `*/shooting/`, `/play-index/*.cgi?*`. Blocks `GPTBot` and `AhrefsBot` from the whole site | Not reviewed | Season-level pages aren't disallowed. Sports Reference publishes its own bot-traffic rules; read them before use                                |
| NBA.com stats (`stats.nba.com`)                               | `stats.nba.com/robots.txt` returns 404 (no file). `www.nba.com/robots.txt` disallows `/api/*`                                                                                                         | Not reviewed | The stats endpoints aren't a documented public API. No file is not a yes; terms decide                                                          |
| `cdn.nba.com`                                                 | 403 Access Denied                                                                                                                                                                                     | Not reviewed | Treated as disallowed                                                                                                                           |
| Dan's NBA Analytics database (80 seasons, 1946-47 to 2025-26) | n/a                                                                                                                                                                                                   | See below    | Ingests box scores from the BallDontLie API with Dan's API key. **Chosen**                                                                      |
| ESPN site API (`site.api.espn.com`), checked 2026-12-07       | `robots.txt` returns 403; the scoreboard, summary and injuries endpoints return 200                                                                                                                   | Not reviewed | **Chosen for the season under way** (see [Season under way](#season-under-way-espn)). Licenses aren't a blocker for this project (Dan, 2026-12) |

## In use

- **Source:** box scores from the [BallDontLie API](https://api.balldontlie.io/v1), ingested by Dan's NBA Analytics project (`ingest.py`, paced and retrying, with his own API key). Upstream confirmed from that project's code on 2026-12-05.
- **Decision:** on 2026-12-05 Dan approved using this data in the public app. BallDontLie's terms weren't read for this repo; that's his call as the key holder.
- **What's committed:** `data/nba/player_seasons.json`, regular-season totals per player for 2001-02 to 2025-26 (players with 100+ minutes in some season; from 2001-02 since 2026-12-08, so the first projection backtest is 2004-05), with the source, the last game date (`asOf`), the export date and the snapshot's SHA-256. No game-level rows.
- **How:** `cd pipelines && uv run python -m nba.stats_export <path to nba_snapshot.duckdb>`. It opens the snapshot read-only. Tests: `pipelines/tests/test_nba_stats_export.py`.
- **Not in the data:** birth dates (so no age curve), salaries, possessions.
- **Team export:** `uv run python -m nba.team_export <snapshot>` writes `data/nba/team_seasons.json`: record, margin, estimated pace and ratings per team-season. It covers 2004-05 (the first 30-team season) to 2025-26 and stops unless each season has 30 teams and its full count of games: 1,230, or the shortened counts in `SEASON_GAMES` (990 in 2011-12 after the lockout, 1,229 in 2012-13 after a game was cancelled, 1,059 in 2019-20, 1,080 in 2020-21). `games_export` and `playoffs_export` cover the same seasons.
- **Profile export:** `uv run python -m nba.profiles_export <snapshot>` writes `data/nba/player_profiles.json` for the player pages: bio (height, weight, draft, college, country), a line per season for the regular season and the playoffs since 1996-97 with every box score total and minute-weighted advanced stats, on/off and with/without margins, missed stretches and the last 10 games. Still season-level except the last 10 games.
  - **On/off** comes from box score plus-minus: off-court margin = team's final margin − his plus-minus, over the game's minutes (48 + 5 per overtime) minus his. It's left out when plus-minus is missing in more than 20% of his games (all seasons before 2019-20, and most of 2023-24).
  - **Daily:** `uv run python -m nba.profiles_export --refresh nba/.cache/espn/season.json` rebuilds the season under way from ESPN's box scores alone, on top of the last full export (the daily refresh runs it). Players are matched by name against the database players the full export saw (`databaseNames`, kept in the file). On the same data it writes exactly what the full export does.
  - **Missed stretches** are runs of 3+ straight team games he sat while on the roster, from 2022-23 on (earlier box scores leave out most DNP rows). The database records no reasons; for the season under way ESPN does (below).
- **Who sat:** `uv run python -m nba.games_missed_export <snapshot>` writes `data/nba/games_missed.json` for the forecast's injury cost: for 2016-17 to 2025-26, the team games each rotation player (12+ minutes a game when he played) missed, as runs of game numbers. Box scores list who was out only from 2022-23, so a game missed is one inside his stretch with the team that he didn't play: the whole season for one team, first to last game with each team after a trade. It stops unless every team-season's game count matches `games.json`. Tests: `pipelines/tests/test_nba_games_missed_export.py`.
- **Check: player points vs final score.** They match in every game of 2024-25 and 2025-26, and in all but 11 games of 2023-24 (the count is kept in the file as `boxScoreMismatches`). Minutes aren't checked yet.

## Season under way (ESPN)

BallDontLie's free tier stopped serving box scores on 2026-12-06 (HTTP 401), and `cdn.nba.com` refuses automated requests, so 2026-27 comes from ESPN's public site API.

- **How:** `cd pipelines && uv run python -m nba.espn_feed` reads each day's scoreboard, every final game's summary and the league injury report, one request at a time, a second apart. Raw responses are cached in `pipelines/nba/.cache/espn/` (git-ignored); a final game is fetched once. Then `uv run python -m nba.profiles_export <snapshot> --current pipelines/nba/.cache/espn/season.json` swaps the database's rows for ESPN's in that season. Tests: `pipelines/tests/test_nba_espn_feed.py`.
- **What it adds:** which games each player played (`data/nba/season_played.json`, for the forecast's who-was-out), box score lines for every player, the reason a player sat (coach's decision, or the injury when he was ruled out and left off the box score), and the current injury report (status, injury, ESPN's estimated return date). ESPN's written notes aren't kept.
- **Matching players:** by name (no accents, punctuation, case or Jr./II), against players who've played since 2019-20, so a namesake from another era can't take the match. Nicknames are listed in `ALIASES` (Ace Bailey = Airious Bailey). A name two players share matches no one. Players the database doesn't have yet (this year's rookies) get a profile keyed by their negative ESPN id; they're in the league ranks but have no page until they have a projection.
- **Advanced stats are estimates.** A box score has no advanced stats, so `estimate_advanced` computes them with the Basketball-Reference and NBA.com formulas. Three stand-ins: the database's official per-game PIE counts only the events while the player was on the floor, so his share of the minutes scales the game's total; pace is the whole game's; team totals are the players' sums. A scale factor per stat, fitted on 2023-24 and 2024-25, corrects the level (mostly team rebounds and turnovers, which official totals include). Checked on 2025-26, which the fit never saw, season lines for 379 players with 500+ minutes (`uv run python -m nba.estimate_check <snapshot> 2025`):

  | Stat           | Spread across players | Mean miss, raw | Mean miss, scaled | Correlation |
  | -------------- | --------------------- | -------------- | ----------------- | ----------- |
  | Usage          | 5.4 pts               | 0.69 pts       | 0.18 pts          | 0.999       |
  | PIE            | 3.1 pts               | 0.27 pts       | 0.27 pts          | 0.991       |
  | Assist %       | 8.4 pts               | 0.49 pts       | 0.45 pts          | 0.997       |
  | Off. rebound % | 3.4 pts               | 0.72 pts       | 0.14 pts          | 0.998       |
  | Def. rebound % | 4.9 pts               | 1.85 pts       | 0.33 pts          | 0.997       |
  | Rebound %      | 3.8 pts               | 1.28 pts       | 0.17 pts          | 0.999       |
  | Turnover ratio | 2.4                   | 0.07           | 0.07              | 0.999       |
  | Pace           | 2.3                   | 0.67           | 0.64              | 0.932       |

  Offensive and defensive rating need to know who was on the floor, so they're left blank for the season under way.

## Before adding another source

1. Dan reads the terms for the chosen source and records here what they allow (automated access, storage, showing derived numbers in a public app), with the date.
2. If a source refuses or the terms say no, it's dropped. No browser automation or other workarounds.
3. Same handling as contracts: raw pages local and git-ignored, normalized facts committed with an `as_of` date, one request at a time at or above the crawl delay.
4. Checks: team totals from player rows match the team's own totals; minutes sum to the team's minutes for each season.
