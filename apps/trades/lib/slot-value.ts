import "server-only";
import { LEAGUE_2026_27 as L, minimumSalary, rookieContract } from "@dwl/cba-rules";
import { draftValueCurve, type HistoryPick } from "@dwl/player-model/draft";
import { ROOKIE_CHANGE_CARRIED } from "@dwl/player-model/fit";
import historyData from "../../../data/nba/draft_history.json";
import { MARKET, MARKET_POINTS } from "@/lib/player-value";

/** What each draft slot returns (docs/evals/draft-value-v0.md), for picks and for rookies. */

// The slot curve, priced at today's market.
const gs = MARKET_POINTS.map((p) => p.gameScore).sort((a, b) => b - a);
/** Game Score per game of about the 150th best player (five a team) and the 240th (eight). */
export const STARTER_GS = gs[149] ?? 10;
export const ROTATION_GS = gs[239] ?? 7;
const curveAt = (change: number) =>
  draftValueCurve(historyData.picks as unknown as HistoryPick[], {
    worth: (g) => MARKET.at(g + change),
    salary: (pick, year) =>
      pick <= 30 ? rookieContract(pick, L).salaries[year]! : minimumSalary(year, L),
    guaranteed: (pick, year) => pick <= 30 && year < 2,
    starter: STARTER_GS,
    rotation: ROTATION_GS,
  });
export const CURVE = curveAt(0);
export const valueAt = (slot: number) => CURVE[slot - 1]?.surplus ?? 0;

/**
 * What a rookie's deal is worth once he's playing: every past pick's seasons at his slot, moved by
 * the part of his change from the slot's average that lasts (docs/evals/team-fit-v0.md, "Rookies").
 */
export const rookieValueAt = (slot: number, change: number) =>
  curveAt(ROOKIE_CHANGE_CARRIED * change)[slot - 1]?.surplus ?? 0;
