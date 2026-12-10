/**
 * The mental ratings in a game (ADR-013; model spec, section 5). Each is curated on a 0-100 scale
 * where 50 is a typical NBA player, and each only moves make chances, in logits, in its own
 * moments: competitiveness when a player is behind, clutch and aura when the game is on the line.
 * A rating of 50 moves nothing, so two typical players play exactly the games they did before.
 */
import { PARAMS } from "./params";
import type { Mental } from "./types";

/** A player's ratings as lifts from typical: -1 at 0, 0 at 50, +1 at 100. */
export interface Lift {
  fight: number;
  clutch: number;
  aura: number;
}

export function lift(m: Mental): Lift {
  return {
    fight: (m.competitiveness - 50) / 50,
    clutch: (m.clutch - 50) / 50,
    aura: (m.aura - 50) / 50,
  };
}

/** Late and close: the leader has reached `late` and the margin is `close` or less. */
export function onTheLine(score: readonly [number, number]): boolean {
  const P = PARAMS.mental;
  return Math.max(score[0], score[1]) >= P.late && Math.abs(score[0] - score[1]) <= P.close;
}

/**
 * The shift, in logits, on the make chance of side k's shot at this score. `off` is the
 * shooter's lift and `def` the defender's.
 */
export function mentalShift(
  score: readonly [number, number],
  k: 0 | 1,
  off: Lift,
  def: Lift,
): number {
  const P = PARAMS.mental;
  const behind = score[k === 0 ? 1 : 0] - score[k];
  // Fight grows with the deficit, up to `deficitCap` points.
  const urgency = Math.min(Math.abs(behind), P.deficitCap) / P.deficitCap;
  let s = 0;
  if (behind > 0) s += P.fightOffense * off.fight * urgency;
  else if (behind < 0) s -= P.fightDefense * def.fight * urgency;
  if (onTheLine(score)) s += P.clutch * off.clutch - P.aura * def.aura;
  return s;
}
