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

Box score exports from the NBA Analytics snapshot (read-only): season totals for the model, team-seasons, and player profiles for the player pages. Source, limits and checks: `docs/data/stats-source.md`.

```bash
cd pipelines && uv run python -m nba.profiles_export /path/to/nba_snapshot.duckdb
```
