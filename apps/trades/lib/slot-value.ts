import "server-only";
import { LEAGUE_2026_27 as L, minimumSalary, rookieContract } from "@dwl/cba-rules";
import { draftValueCurve, type HistoryPick } from "@dwl/player-model/draft";
import historyData from "../../../data/nba/draft_history.json";
import { MARKET, MARKET_POINTS } from "@/lib/player-value";

/** What each draft slot returns (docs/evals/draft-value-v0.md), for picks and for rookies. */

// The slot curve, priced at today's market.
const gs = MARKET_POINTS.map((p) => p.gameScore).sort((a, b) => b - a);
/** Game Score per game of about the 150th best player (five a team) and the 240th (eight). */
export const STARTER_GS = gs[149] ?? 10;
export const ROTATION_GS = gs[239] ?? 7;
export const CURVE = draftValueCurve(historyData.picks as unknown as HistoryPick[], {
  worth: (g) => MARKET.at(g),
  salary: (pick, year) =>
    pick <= 30 ? rookieContract(pick, L).salaries[year]! : minimumSalary(year, L),
  guaranteed: (pick, year) => pick <= 30 && year < 2,
  starter: STARTER_GS,
  rotation: ROTATION_GS,
});
export const valueAt = (slot: number) => CURVE[slot - 1]?.surplus ?? 0;
