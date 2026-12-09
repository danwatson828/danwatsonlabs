/**
 * The game skills on the tale of the tape. Each rating is an era-relative z-score from box scores
 * (ADR-009): 0 is average for the player's own seasons. Shown as a percentile, so 50 is an
 * average player of his time and 99 is the best of it. The values are the ones the engine plays
 * with (fromExport), so the card and the game never disagree.
 */
import { fromExport, type RatingField } from "@dwl/gameto11-engine";
import { isEstimate, type Pick } from "./pick";

export interface Skill {
  label: string;
  fields: RatingField[];
}

export const SKILLS: Skill[] = [
  { label: "Finishing", fields: ["finishing"] },
  { label: "Midrange", fields: ["midrange"] },
  { label: "Three", fields: ["three"] },
  { label: "1-on-1", fields: ["creation"] },
  { label: "Ball security", fields: ["ballSecurity"] },
  { label: "Rebounding", fields: ["offReb", "defReb"] },
  { label: "Defense", fields: ["onBallDefense"] },
  { label: "Rim protection", fields: ["rimProtection"] },
];

/** The standard normal CDF (Abramowitz and Stegun 7.1.26, error under 1.5e-7). */
function phi(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** A z-score as a percentile of his era, kept between 1 and 99. */
export const percentile = (z: number): number =>
  Math.min(99, Math.max(1, Math.round(100 * phi(z))));

/** One skill for one pick, with the weakest source among its fields (an estimate if any is). */
export function skill(p: Pick, s: Skill): { v: number; src: string } {
  const r = fromExport(p.profile, p.window).ratings;
  const z = s.fields.reduce((sum, f) => sum + r[f], 0) / s.fields.length;
  const srcs = s.fields.map((f) => p.profile[p.window].ratings[f].src);
  return { v: percentile(z), src: srcs.find(isEstimate) ?? srcs[0]! };
}
