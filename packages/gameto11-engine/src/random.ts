/**
 * Random numbers (model spec, sections 8 and 9).
 *
 * The game stream is counter-based: every roll is a hash of (game seed, possession, attempt
 * within the possession, roll type). Evening out one factor changes only the rolls it touches,
 * which is what makes the factor ablation precise (common random numbers). The presentation
 * stream (court spots, flourishes) is a separate sequential Mulberry32 generator from
 * @dwl/player-model, so it can never move an outcome.
 */
import type { Window } from "./types";

/** Roll types: part of every game-stream key. */
export const ROLL = {
  turnover: 1,
  turnoverKind: 2,
  move: 3,
  separation: 4,
  block: 5,
  make: 6,
  foul: 7,
  rebound: 8,
  putback: 9,
  /** The data range's two uniforms per uncertain field (key: draw, field and side). */
  drawU1: 10,
  drawU2: 11,
  /** Each side's game-day form (key: possession 0, attempt = side index). */
  formU1: 12,
  formU2: 13,
} as const;

/** "lowbias32" integer finalizer (Chris Wellons): a well-mixed 32-bit hash step. */
function mix32(x: number): number {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

const TWO_32 = 4294967296;

/** A uniform number in [0, 1) for one roll of one game. */
export function roll(seed: number, poss: number, attempt: number, type: number): number {
  let h = mix32((seed ^ 0x9e3779b9) >>> 0);
  h = mix32((h ^ Math.imul(poss + 1, 0x85ebca77)) >>> 0);
  h = mix32((h ^ Math.imul(attempt + 1, 0xc2b2ae3d)) >>> 0);
  h = mix32((h ^ Math.imul(type, 0x27d4eb2f)) >>> 0);
  return h / TWO_32;
}

/** The seed of game g in a run. */
export function gameSeed(runSeed: number, g: number): number {
  return mix32((mix32(runSeed >>> 0) ^ Math.imul(g + 1, 0x9e3779b1)) >>> 0);
}

/** FNV-1a over a string, then mixed. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return mix32(h >>> 0);
}

/**
 * The fixed seed for a matchup's 10,000-game run: model version, data version, and the two
 * players in alphabetical order with their windows. Independent of the seed in the link.
 */
export function matchupSeed(m: {
  modelVersion: string;
  dataVersion: string;
  a: { slug: string; window: Window };
  b: { slug: string; window: Window };
}): number {
  const sides = [`${m.a.slug}:${m.a.window}`, `${m.b.slug}:${m.b.window}`].sort();
  return hashString(`${m.modelVersion}|${m.dataVersion}|${sides[0]}|${sides[1]}`);
}

/** A standard normal draw from two uniforms (Box-Muller). */
export function normal(u1: number, u2: number): number {
  return Math.sqrt(-2 * Math.log(1 - u1)) * Math.cos(2 * Math.PI * u2);
}
