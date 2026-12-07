import "server-only";
import { addDays, LEAGUE_2026_27 } from "@dwl/cba-rules";
import type { SeasonInputs } from "@/components/trade-builder";
import { FIXTURES, FORECAST_SEED, MODEL, PER_GS, PLAYER_SD, TEAMS_NOW } from "@/lib/season";

/** What the browser needs to replay the rest of the season: standings, schedule, model. */
export const SEASON_INPUTS: SeasonInputs = {
  teams: TEAMS_NOW.map(({ code, conference, wins, losses, strength }) => ({
    code,
    conference,
    wins,
    losses,
    strength,
  })),
  fixtures: [...FIXTURES],
  model: MODEL,
  perGs: PER_GS,
  playerSd: PLAYER_SD,
  seed: FORECAST_SEED,
  afterDeadline: addDays(LEAGUE_2026_27.tradeDeadline, 1),
};
