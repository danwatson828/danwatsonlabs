/**
 * The result screen's words: the takeaway line and the top factors.
 * Everything here reads engine results; nothing is computed twice.
 */
import {
  GROUPS,
  type DataRange,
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

/** The top factors, biggest first, each with whom it favors. */
export function topFactors(why: Why, n = 3): Factor[] {
  return why.effects
    .map((e) => ({
      group: e.group,
      label: GROUPS[e.group].label,
      points: Math.abs(e.effect) * 100,
      favors: (e.effect >= 0 ? "a" : "b") as Side,
    }))
    .filter((f) => f.points >= SMALL)
    .slice(0, n);
}

/** Whole points, never "−0": 0.4 → "<1". */
export function points(p: number): string {
  return p < 1 ? "<1" : String(Math.round(p));
}

export interface Takeaway {
  /** "Jordan wins 11–8, and would win 63 of 100." */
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
  const hi = Math.max(...final.score);
  const lo = Math.min(...final.score);
  const pWin = w === "a" ? wp.pA : 1 - wp.pA;
  const of100 = pct(pWin);
  const upset = pWin < 0.5;
  const headline = upset
    ? `Upset! ${winnerName} wins ${hi}–${lo}, but would win only ${of100} of 100.`
    : `${winnerName} wins ${hi}–${lo}, and would win ${of100} of 100.`;

  // The reason is about the favorite: the biggest factor in its favor.
  const fav: Side = wp.pA >= 0.5 ? "a" : "b";
  const top = why ? topFactors(why, 13).find((f) => f.favors === fav) : undefined;
  let reason: string | null = null;
  if (Math.abs(wp.pA - 0.5) < 0.02) reason = "A coin flip. Nothing separates them.";
  else if (top)
    reason = `${top.label} is the difference${fav === w ? "" : `, and it usually favors ${names[fav]}`}.`;
  else if (lopsided(wp)) reason = `${names[fav]} is better at nearly everything.`;
  return { headline, reason, upset };
}

/** So far ahead that evening out any one edge still leaves the same winner. */
const lopsided = (wp: WinProbability): boolean => Math.abs(wp.pA - 0.5) >= LOPSIDED - 0.5;
const LOPSIDED = 0.95;

/** What the scorecard says when no edge clears the noise bar. */
export function noEdgeLine(wp: WinProbability): string {
  return lopsided(wp)
    ? "No single edge decides it: even it out, and the same player still wins."
    : "No single edge matters much. It comes down to the bounces.";
}

/** "With the uncertain stats redrawn, Jordan wins 58 to 67 of 100." */
export function rangeLine(
  names: { a: string; b: string },
  wp: WinProbability,
  range: DataRange,
): string {
  const fav: Side = wp.pA >= 0.5 ? "a" : "b";
  const lo = fav === "a" ? range.p10 : 1 - range.p90;
  const hi = fav === "a" ? range.p90 : 1 - range.p10;
  const [x, y] = [pct(lo), pct(hi)];
  return x === y
    ? `With the uncertain stats redrawn, ${names[fav]} still wins ${x} of 100.`
    : `With the uncertain stats redrawn, ${names[fav]} wins ${x} to ${y} of 100.`;
}

/** What having the ball first is worth, in points, to whoever has it. */
export function firstBallLine(wp: WinProbability): string {
  const p = wp.firstBall * 100;
  if (Math.abs(p) < 1) return "Having the ball first is worth less than a point here.";
  return `Having the ball first is worth ${points(Math.abs(p))} points of win probability here.`;
}
