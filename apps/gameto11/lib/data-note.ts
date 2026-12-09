/** The data-confidence chip's words (model spec, section 6). */
import type { Confidence, ExportedProfile, Window } from "@dwl/gameto11-engine";
import { displayName } from "./names";

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  solid: "Data: solid",
  "some-gaps": "Data: some gaps",
  thin: "Data: thin",
};

const STAT_NAMES: Record<string, string> = {
  min: "minutes",
  oreb: "rebound splits",
  stl: "steals",
  blk: "blocks",
  tov: "turnovers",
  fga: "shot attempts",
};

function list(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`;
}

/** One player's gaps, in a sentence, or null when the record is complete. */
export function gapNote(p: ExportedProfile, window: Window): string | null {
  const w = p[window];
  const missing = Object.entries(STAT_NAMES)
    .filter(([k]) => (w.coverage[k] ?? 1) < 0.5)
    .map(([, v]) => v);
  const name = displayName(p);
  const parts: string[] = [];
  if (missing.length)
    parts.push(
      `Box scores from ${name}'s seasons rarely recorded ${list(missing)}, so those are estimated.`,
    );
  if (w.seasons[1] < 1979)
    parts.push(`No three-point line yet: ${name}'s range is estimated from free-throw shooting.`);
  const estimated = Object.values(p.body).filter(
    (v) => v.src !== "db" && v.src !== "curated",
  ).length;
  if (!p.featured && estimated)
    parts.push(`${name}'s length and athleticism are estimated from size and stats.`);
  return parts.length ? parts.join(" ") : null;
}
