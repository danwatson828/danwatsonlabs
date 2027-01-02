# pipelines/nba

Loads NBA contract data into Neon Postgres for `apps/trades` and `packages/cba-rules`.

## `contracts_template.csv`

Long format: **one row per player per season.** Guarantee status and options vary by season, so they're columns on each row, not on the contract.

| column | type | notes |
|---|---|---|
| `team` | string | Team abbreviation (3 letters). |
| `player` | string | Player name as displayed. |
| `season` | `YYYY-YY` | e.g. `2026-27`. |
| `salary` | integer | Cap hit in whole US dollars, no separators. |
| `guarantee_status` | enum | `guaranteed` \| `partial` \| `non_guaranteed` |
| `option_type` | enum | `none` \| `player` \| `team` \| `early_termination` (the option applies to *that* season) |

Example rows use fictional teams/players (`EXA`, `EXB`). Keep it that way. Real data is loaded from a source, not committed by hand.
The TypeScript mirror of this schema is `packages/cba-rules/src/types.ts`. Change both together.

## `contracts_export.py`

Writes `data/nba/contracts.json`: 2026-27 salaries for every rostered player, from a pinned MIT-licensed dataset. One season only, no dead money. Source, limits and checks: `docs/data/contracts-source.md`.

```bash
cd pipelines && uv run python -m nba.contracts_export
```

## `stats_export.py`, `team_export.py`, `profiles_export.py`

Box score exports from the NBA Analytics snapshot (read-only): season totals for the model, team-seasons, and player profiles for the player pages. Source, limits and checks: `docs/data/stats-source.md`. The daily refresh keeps the profiles' season under way current without the snapshot: `uv run python -m nba.profiles_export --refresh nba/.cache/espn/season.json`.

```bash
cd pipelines && uv run python -m nba.profiles_export /path/to/nba_snapshot.duckdb
```

## `games_missed_export.py`

Who sat each game, 2016-17 to 2025-26, for the forecast's injury cost and its backtest (`data/nba/games_missed.json`). Box scores list who was out only from 2022-23, so a game missed is a team game in a rotation player's stretch with the team that he didn't play. Source and limits: `docs/data/stats-source.md`.

```bash
cd pipelines && uv run python -m nba.games_missed_export /path/to/nba_snapshot.duckdb
```

## `gameto11_export.py`

Player profiles for Game to 11 (`data/gameto11/players/<slug>.json` and `data/gameto11/index.json`): every player with 200+ regular-season games, with era-relative ratings for a peak and a career window, gaps filled by a ridge-regression estimate, and a source and uncertainty on every field. Hand-kept inputs: `data/gameto11/curated.csv` (featured players) and `data/gameto11/teams.csv` (franchise names and colors by season). Method: `docs/gameto11/model-spec.md`, sections 2-4.

```bash
cd pipelines && uv run python -m nba.gameto11_export /path/to/nba_snapshot.duckdb
```

## `espn_feed.py` (runs every morning)

This season's results, schedule and injury report from ESPN's public site API (see its docstring). It writes `data/nba/season_games.json` (results and games to come), `data/nba/injuries.json` (who is out, with the injury and expected return, without ESPN's write-ups) and `data/nba/season_played.json` (which games each player played). Raw responses stay in `nba/.cache/espn` (git-ignored).

`.github/workflows/data-refresh.yml` runs it at 11:00 UTC daily, then saves the morning's forecast (`apps/trades/scripts/snapshot-forecast.ts` → `data/nba/forecast_history.json`), and sends them all to `main` through one pull request on `data/daily-refresh`. Why and how to switch on self-merging: [ADR-008](../../docs/adr/008-daily-data-refresh.md).

By hand: `uv run python -m nba.espn_feed`, then `pnpm --filter @dwl/trades snapshot`.

Public impact ratings, for the second opinion on players (`docs/evals/impact-v0.md`). Download this season's file from the source named in the script, into a folder of its own. `nba.impact_check` reruns the tests and needs every season's file.

```bash
cd pipelines && uv run python -m nba.impact_export /path/to/folder
```
