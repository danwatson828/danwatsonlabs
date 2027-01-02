/**
 * The result screen's words: the takeaway line and the top factors.
 * Everything here reads engine results; nothing is computed twice.
 */
import {
  GROUPS,
  type GroupId,
  type Side,
  type Why,
  type WinProbability,
} from "@dwl/gameto11-engine";
import { pct } from "./format";

export interface Factor {
  group: GroupId;
  label: string;
  /** Points of win probability, always positive. */
  points: number;
  favors: Side;
}

const SMALL = 0.5; // points: under this a factor is noise at these run sizes

/** Every factor over the noise, biggest first, each with whom it favors. */
function factorsOf(why: Why): Factor[] {
  return why.effects
    .map((e) => ({
      group: e.group,
      label: GROUPS[e.group].label,
      points: Math.abs(e.effect) * 100,
      favors: (e.effect >= 0 ? "a" : "b") as Side,
    }))
    .filter((f) => f.points >= SMALL);
}

/**
 * The top three factors. If they all favor one player, the other's two biggest follow (from a
 * point up), so the scorecard never shows one side of a close matchup.
 */
export function topFactors(why: Why): Factor[] {
  const all = factorsOf(why);
  const top = all.slice(0, 3);
  const side = top[0]?.favors;
  if (top.some((f) => f.favors !== side)) return top;
  return [...top, ...all.filter((f) => f.favors !== side && f.points >= 1).slice(0, 2)];
}

/**
 * What's left when every skill, body and signature-move gap is evened out: the shots each player
 * takes and the era his numbers come from. Under three points it could be noise (5,000 games).
 */
export function styleLine(names: { a: string; b: string }, why: Why): string | null {
  if (Math.abs(why.pAll - 0.5) < 0.03) return null;
  const fav: Side = why.pAll > 0.5 ? "a" : "b";
  const wins = pct(fav === "a" ? why.pAll : 1 - why.pAll);
  return `With every edge evened out, ${names[fav]} would win ${wins} of 100, from shot choice and the eras their stats come from.`;
}

/** Whole points, never "−0": 0.4 → "<1". */
export function points(p: number): string {
  return p < 1 ? "<1" : String(Math.round(p));
}

export interface Takeaway {
  /** "Jordan beats LeBron 11–8, and would win 63 of 100." */
  headline: string;
  /** "Quickness is the difference." */
  reason: string | null;
  upset: boolean;
}

export function takeaway(
  names: { a: string; b: string },
  final: { winner: Side; score: [number, number] },
  wp: WinProbability,
  why: Why | null,
): Takeaway {
  const w = final.winner;
  const winnerName = names[w];
  const loserName = names[w === "a" ? "b" : "a"];
  const hi = Math.max(...final.score);
  const lo = Math.min(...final.score);
  const pWin = w === "a" ? wp.pA : 1 - wp.pA;
  // One rounding for both players, so their wins add to 100.
  const of100 = w === "a" ? pct(wp.pA) : 100 - pct(wp.pA);
  const coinFlip = Math.abs(wp.pA - 0.5) < 0.02;
  const upset = pWin < 0.5 && !coinFlip;
  const headline = upset
    ? `Upset! ${winnerName} beats ${loserName} ${hi}–${lo}, but would win only ${of100} of 100.`
    : `${winnerName} beats ${loserName} ${hi}–${lo}, and would win ${of100} of 100.`;

  // The reason is about the favorite: the biggest factor in its favor.
  const fav: Side = wp.pA >= 0.5 ? "a" : "b";
  const best = (s: Side) => (why ? factorsOf(why).find((f) => f.favors === s) : undefined);
  const top = best(fav);
  const [forA, forB] = [best("a"), best("b")];
  let reason: string | null = null;
  if (coinFlip)
    reason =
      forA && forB
        ? `A coin flip: ${names.a} has the edge in ${forA.label.toLowerCase()}, ${names.b} in ${forB.label.toLowerCase()}.`
        : "A coin flip.";
  else if (top)
    reason = `${top.label} is the difference${fav === w ? "" : `, and it usually favors ${names[fav]}`}.`;
  else if (lopsided(wp)) reason = `${names[fav]} is better at nearly everything.`;
  return { headline, reason, upset };
}

/** So far ahead that evening out any one edge still leaves the same winner. */
const lopsided = (wp: WinProbability): boolean => Math.abs(wp.pA - 0.5) >= LOPSIDED - 0.5;
const LOPSIDED = 0.95;

/**
 * Edges measured one at a time don't add up to all of them at once. The gap is signed toward
 * player a (engine: joint effect minus the sum), so the line names whom the sum flatters.
 */
export function overlapLine(names: { a: string; b: string }, why: Why): string | null {
  if (Math.abs(why.leftover) < 0.05) return null;
  const more = why.leftover < 0 ? names.a : names.b;
  return `The edges interact: added up one at a time, they come to ${points(Math.abs(why.leftover) * 100)} points more for ${more} than all of them together.`;
}

/** What the scorecard says when no edge clears the noise bar. */
export function noEdgeLine(wp: WinProbability): string {
  return lopsided(wp)
    ? "No single edge decides it: even it out, and the same player still wins."
    : "No single edge matters much. It comes down to the bounces.";
}

/** What having the ball first is worth, in points, to whoever has it. */
export function firstBallLine(wp: WinProbability): string {
  const p = wp.firstBall * 100;
  // Below a point, or under zero, is the noise of 10,000 games.
  if (p < 1) return "Having the ball first is worth less than a point here.";
  const n = points(p);
  return `Having the ball first is worth ${n} ${n === "1" ? "point" : "points"} of win probability here.`;
}
