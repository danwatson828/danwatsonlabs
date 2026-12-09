/**
 * Who dunks, and which plays are dunks. Presentation only: the log says a shot at the rim went
 * in; this says how it looks and how Gus calls it. Taller players and better leapers dunk more of
 * their finishes at the rim, but nobody dunks all of them: the rest are layups, finger rolls and
 * hooks, so a game between two dunkers still has a mix.
 */
import type { Beat } from "./beats";

export interface Hops {
  heightIn: number;
  /** 0-100, on the same all-time scale as the other athletic ratings. */
  vertical: number;
}

/**
 * The share of made drives a player dunks: none for a 6'2" guard with average bounce, about
 * half for Kobe, Jordan and LeBron, and at most 60% (Shaq).
 */
export function dunkShare(h: Hops): number {
  const s = (h.heightIn - 74) * 0.04 + (h.vertical - 60) * 0.008;
  return Math.max(0, Math.min(0.6, s));
}

export const canDunk = (h: Hops): boolean => dunkShare(h) > 0;

const SHOTS = new Set<Beat["kind"]>(["make", "block", "foul"]);

/** A steady 0-1 number for one play, so the same link always shows the same dunks. */
const roll = (i: number): number => (((i + 1) * 2654435761) >>> 0) / 2 ** 32;

export function isDunk(b: Beat, h: Hops): boolean {
  if (!b.move || !SHOTS.has(b.kind)) return false;
  const share = dunkShare(h);
  const u = roll(b.line.i);
  if (b.move === "drive") return u < share;
  if (b.move === "putback") return u < share * 1.2;
  // A big man's post-up sometimes ends at the rim: the drop step.
  return b.move === "post" && h.heightIn >= 80 && u < share * 0.6;
}
