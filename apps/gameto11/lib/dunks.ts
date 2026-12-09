/**
 * Who dunks, and which plays are dunks. Presentation only: the log says a shot at the rim went
 * in; this says how it looks and how Gus calls it. Tall players and leapers dunk their drives and
 * putbacks; big men dunk some of their post-ups too (the drop step).
 */
import type { Beat } from "./beats";

export interface Hops {
  heightIn: number;
  /** 0-100, on the same all-time scale as the other athletic ratings. */
  vertical: number;
}

/** 6'6" and up, or a leaper (vertical 75 or better). */
export const canDunk = (h: Hops): boolean => h.heightIn >= 78 || h.vertical >= 75;

const SHOTS = new Set<Beat["kind"]>(["make", "block", "foul"]);

export function isDunk(b: Beat, h: Hops): boolean {
  if (!canDunk(h) || !b.move || !SHOTS.has(b.kind)) return false;
  if (b.move === "drive" || b.move === "putback") return true;
  // Every other post-up by a big man ends at the rim: the drop step.
  return b.move === "post" && h.heightIn >= 80 && b.line.i % 2 === 0;
}
