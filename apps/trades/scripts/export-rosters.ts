/**
 * Writes each past season's rosters with the projections made before it, for
 * pipelines/nba/impact_check.py:
 *
 *   pnpm --filter @dwl/trades exec tsx --conditions=react-server scripts/export-rosters.ts OUT.json
 */
import { writeFileSync } from "node:fs";
import { SEASON_ROSTERS, TEAM_POINTS } from "../lib/model-lab";

writeFileSync(
  process.argv[2]!,
  JSON.stringify({
    rosters: [...SEASON_ROSTERS].map(([season, teams]) => [season, [...teams]]),
    points: TEAM_POINTS,
  }),
);
