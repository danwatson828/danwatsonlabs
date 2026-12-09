/**
 * The reel: the game's best plays, in order, instead of every possession. Pure and
 * deterministic, like the beats it picks from, so the same link shows the same highlights.
 */
import type { Beat } from "./beats";

export interface Highlight extends Beat {
  /** The score just before this play, so the scoreboard can jump between highlights. */
  before: [number, number];
}

export const REEL_LENGTH = 8;

const run = (b: Beat) =>
  Math.max(0, ...b.tags.filter((t) => t.startsWith("run:")).map((t) => Number(t.slice(4))));

/** How much a play deserves a spot in the reel. */
export function excitement(b: Beat): number {
  const t = new Set(b.tags);
  let x = 0;
  switch (b.kind) {
    case "make":
      x = 2;
      if (b.move === "three" || b.move === "fadeaway" || b.move === "putback") x += 1;
      if (b.move === "drive" || b.move === "post") x += 0.5;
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
export function pickHighlights(beats: readonly Beat[], length = REEL_LENGTH): Highlight[] {
  const withBefore: Highlight[] = beats.map((b, k) => ({
    ...b,
    before: k ? [...beats[k - 1]!.score] : [0, 0],
  }));
  const end = withBefore.findIndex((b) => b.kind === "end");
  const last = end > 0 ? end - 1 : withBefore.length - 1;
  const keep = new Set<number>([last]);
  if (end >= 0) keep.add(end);
  const ranked = withBefore
    .map((b, k) => ({ k, x: excitement(b) }))
    .filter(({ k, x }) => x > 0 && !keep.has(k))
    .sort((p, q) => q.x - p.x || q.k - p.k);
  for (const { k } of ranked) {
    if (keep.size >= length + (end >= 0 ? 1 : 0)) break;
    keep.add(k);
  }
  return [...keep].sort((p, q) => p - q).map((k) => withBefore[k]!);
}
