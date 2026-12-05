# NBA stats data source

For v2 player evaluation and projections. Spec: [PRD](../prd/nba-trade-machine.md). Method: [projections plan](../methods/nba-projections-plan.md). Status: **not cleared**. The same gate as [contracts-source](contracts-source.md) applies: robots.txt first, terms read and recorded, stop on any refusal.

## Needed

Player-season totals and per-possession rates, minutes, games, age, position and height, and team possessions and point margin, for about the last 15 seasons. Play-by-play and lineup data are out of scope for v2.

## Candidates (checked 2026-12-04)

| Source                                                                         | robots.txt                                                                                                                                                                                            | Terms        | Notes                                                                                                                       |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Basketball-Reference (player, team and season pages)                           | Readable. For all agents: `Crawl-delay: 3`; disallows `*/gamelog/`, `*/splits/`, `*/on-off/`, `*/lineups/`, `*/shooting/`, `/play-index/*.cgi?*`. Blocks `GPTBot` and `AhrefsBot` from the whole site | Not reviewed | Season-level pages aren't disallowed. Sports Reference publishes its own bot-traffic rules; read them before use            |
| NBA.com stats (`stats.nba.com`)                                                | `stats.nba.com/robots.txt` returns 404 (no file). `www.nba.com/robots.txt` disallows `/api/*`                                                                                                         | Not reviewed | The stats endpoints aren't a documented public API. No file is not a yes; terms decide                                      |
| `cdn.nba.com`                                                                  | 403 Access Denied                                                                                                                                                                                     | Not reviewed | Treated as disallowed                                                                                                       |
| A box-score database available in Dan's tools (80 seasons, 1946-47 to 2025-26) | n/a                                                                                                                                                                                                   | Unknown      | Origin and license unknown. Usable for research and backtests only if its license allows; not for the public app until then |

## Before building

1. Dan reads the terms for the chosen source and records here what they allow (automated access, storage, showing derived numbers in a public app), with the date.
2. If a source refuses or the terms say no, it's dropped. No browser automation or other workarounds.
3. Same handling as contracts: raw pages local and git-ignored, normalized facts committed with an `as_of` date, one request at a time at or above the crawl delay.
4. Checks: team totals from player rows match the team's own totals; minutes sum to the team's minutes for each season.
