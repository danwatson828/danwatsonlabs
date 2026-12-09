/**
 * The reel: the game's best plays, in order, instead of every possession. Pure and
 * deterministic, like the beats it picks from, so the same link shows the same highlights.
 */
import type { Side } from "@dwl/gameto11-engine";
import type { Beat } from "./beats";
import { isDunk, type Hops } from "./dunks";

export interface Highlight extends Beat {
  /** The score just before this play, so the scoreboard can jump between highlights. */
  before: [number, number];
}

export const REEL_LENGTH = 8;

const run = (b: Beat) =>
  Math.max(0, ...b.tags.filter((t) => t.startsWith("run:")).map((t) => Number(t.slice(4))));

/** How much a play deserves a spot in the reel. A dunk is the best thing in basketball. */
export function excitement(b: Beat, hops?: Record<Side, Hops>): number {
  const t = new Set(b.tags);
  let x = 0;
  switch (b.kind) {
    case "make":
      x = 2;
      if (b.move === "three" || b.move === "fadeaway" || b.move === "putback") x += 1;
      if (b.move === "drive" || b.move === "post") x += 0.5;
      if (hops && isDunk(b, hops[b.off])) x += 2.5;
      break;
    case "block":
      x = 4;
      break;
    case "turnover":
      x = /STRIPPED/.test(b.pop.main) ? 3 : 0.5;
      break;
    case "miss":
      x = t.has("gamePoint") ? 1.5 : 0;
      break;
    default:
      return 0;
  }
  if (t.has("leadChange")) x += 3;
  if (t.has("gamePoint")) x += 2;
  if (t.has("tied")) x += 1;
  if (t.has("signature")) x += 2;
  if (t.has("longShot")) x += 1;
  if (t.has("firstScore")) x += 1;
  if (run(b) >= 3) x += 2;
  return x;
}

/**
 * Picks up to `length` plays, always ending with the winning play and the final whistle. Ties
 * go to the later play: the end of a game is where the drama is.
 */
export function pickHighlights(
  beats: readonly Beat[],
  length = REEL_LENGTH,
  hops?: Record<Side, Hops>,
): Highlight[] {
  const withBefore: Highlight[] = beats.map((b, k) => ({
    ...b,
    before: k ? [...beats[k - 1]!.score] : [0, 0],
  }));
  const end = withBefore.findIndex((b) => b.kind === "end");
  const last = end > 0 ? end - 1 : withBefore.length - 1;
  const keep = new Set<number>([last]);
  if (end >= 0) keep.add(end);
  const ranked = withBefore
    .map((b, k) => ({ k, x: excitement(b, hops) }))
    .filter(({ k, x }) => x > 0 && !keep.has(k))
    .sort((p, q) => q.x - p.x || q.k - p.k);
  for (const { k } of ranked) {
    if (keep.size >= length + (end >= 0 ? 1 : 0)) break;
    keep.add(k);
  }
  return [...keep].sort((p, q) => p - q).map((k) => withBefore[k]!);
}

/**
 * One step of the broadcast. A tick shows a play on the scoreboard and in the play-by-play
 * only, quickly; a play step animates highlight `j` in three phases (setup, move, result).
 * `shown` is the last play the scoreboard and the list include (an index into all plays; -1
 * before any). During ticks the stage waits on highlight `j`, the next one.
 */
export interface Step {
  kind: "tick" | "play";
  j: number;
  phase: 0 | 1 | 2;
  shown: number;
  /** For ticks: how many plays tick by before highlight j. */
  gap: number;
}

/** Every play in order: the ones between highlights tick by, the highlights play out. */
export function timeline(all: readonly Beat[], reel: readonly Highlight[]): Step[] {
  const at = new Map(all.map((b, k) => [b.line.i, k]));
  const out: Step[] = [];
  let last = -1;
  reel.forEach((h, j) => {
    const k = at.get(h.line.i)!;
    const gap = k - last - 1;
    for (let s = last + 1; s < k; s++) out.push({ kind: "tick", j, phase: 0, shown: s, gap });
    out.push({ kind: "play", j, phase: 0, shown: k - 1, gap: 0 });
    out.push({ kind: "play", j, phase: 1, shown: k - 1, gap: 0 });
    out.push({ kind: "play", j, phase: 2, shown: k, gap: 0 });
    last = k;
  });
  return out;
}

/** A player's line so far, for the lower third: points, and shots made of shots tried. */
export function lineSoFar(
  all: readonly Beat[],
  upTo: number,
  side: Beat["off"],
): { pts: number; made: number; tried: number } {
  let made = 0;
  let tried = 0;
  for (let k = 0; k <= upTo && k < all.length; k++) {
    const b = all[k]!;
    if (b.off !== side || !b.move) continue;
    if (b.kind === "make") made++;
    if (b.kind === "make" || b.kind === "miss" || b.kind === "block" || b.kind === "foul") tried++;
  }
  const pts = upTo >= 0 ? all[Math.min(upTo, all.length - 1)]!.score[side === "a" ? 0 : 1] : 0;
  return { pts, made, tried };
}
