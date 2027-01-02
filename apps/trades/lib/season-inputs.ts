import "server-only";
import { addDays, LEAGUE_2026_27 } from "@dwl/cba-rules";
import { MIDSEASON_SHARE, MIDSEASON_SHARE_SE } from "@dwl/player-model/fit";
import type { DraftInputs } from "@/components/deal-sim";
import type { SeasonInputs } from "@/components/trade-builder";
import { CARRYOVER, EXPERIENCE_NOW } from "@/lib/experience";
import { YEARS } from "@/lib/draft";
import { TRADES_CLOSED } from "@/lib/timing";
import { valueAt } from "@/lib/slot-value";
import { WIN_FIT } from "@/lib/model-lab";
import {
  ABSENCE_COST,
  FIXTURES,
  FORECAST_SEED,
  KNOWN,
  MODEL,
  PER_GS,
  PLAYER_SD,
  TEAMS_NOW,
} from "@/lib/season";

/** What the browser needs to replay the rest of the season: standings, schedule, model. */
export const SEASON_INPUTS: SeasonInputs = {
  teams: TEAMS_NOW.map(({ code, conference, division, wins, losses, strength }) => ({
    code,
    conference,
    division,
    wins,
    losses,
    strength,
  })),
  fixtures: [...FIXTURES],
  played: KNOWN.played,
  absences: KNOWN.absences.map(({ code, key, until, delta }) => ({ code, key, until, delta })),
  absenceCost: ABSENCE_COST.perGs,
  model: MODEL,
  perGs: PER_GS,
  // Once games are played, a trade has delivered only part of its value that season.
  tradePerGs: PER_GS * (KNOWN.played.length ? MIDSEASON_SHARE : 1),
  tradePerGsSd: PER_GS * (KNOWN.played.length ? MIDSEASON_SHARE_SE : 0),
  playerSd: PLAYER_SD,
  winsPerPoint: WIN_FIT.b,
  topPick: valueAt(1),
  seed: FORECAST_SEED,
  tradesClosed: TRADES_CLOSED,
  afterDeadline: addDays(LEAGUE_2026_27.tradeDeadline, 1),
};

/** What the browser needs to replay the drafts after a deal: how records carry, roster ages. */
export const DRAFT_INPUTS: DraftInputs = {
  carryover: CARRYOVER,
  experience: TEAMS_NOW.map(
    (t) => EXPERIENCE_NOW[t.code] ?? { years: CARRYOVER[0]!.meanExperience, minutes: 0 },
  ),
  years: YEARS,
};
