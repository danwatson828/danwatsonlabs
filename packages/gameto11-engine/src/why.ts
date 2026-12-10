/**
 * The "why": factor ablation (model spec, section 8). A factor is worth as much as the win
 * probability moves when both players are given the same value for it (their average).
 * Every run uses the same game seeds, so evening one factor changes only the rolls it touches.
 */
import type { BodyField, MentalField, Profile, RatingField } from "./types";
import { winProbability } from "./winprob";

interface Group {
  label: string;
  body?: readonly BodyField[];
  ratings?: readonly RatingField[];
  mental?: readonly MentalField[];
}

export const GROUPS = {
  size: { label: "Size and length", body: ["heightIn", "wingspanIn", "standingReachIn"] },
  strength: { label: "Strength", body: ["weightLb", "strength"] },
  quickness: { label: "Quickness", body: ["firstStep", "lateralQuickness"] },
  bounce: { label: "Bounce", body: ["vertical"] },
  handle: { label: "Ball handling", body: ["handle"] },
  finishing: { label: "Finishing", ratings: ["finishing", "foulDraw"] },
  touch: { label: "Shooting touch", ratings: ["midrange"] },
  three: { label: "Three-point range", ratings: ["three"] },
  creation: { label: "Shot creation", ratings: ["creation"] },
  ballSecurity: { label: "Ball security", ratings: ["ballSecurity"] },
  rebounding: { label: "Rebounding", ratings: ["offReb", "defReb"] },
  defense: { label: "Defense", ratings: ["onBallDefense", "hands", "rimProtection", "foulProne"] },
  signature: { label: "Signature moves" },
  competitiveness: { label: "Competitiveness", mental: ["competitiveness"] },
  clutch: { label: "Clutch", mental: ["clutch"] },
  aura: { label: "Aura", mental: ["aura"] },
} as const satisfies Record<string, Group>;

export type GroupId = keyof typeof GROUPS;
const GROUP_IDS = Object.keys(GROUPS) as GroupId[];

/** Both players with one group set to their average. Each field is averaged on its own, so a
 * body stays possible (both reaches exceed both heights, so the averages do too). */
export function evenOut(a: Profile, b: Profile, group: GroupId): [Profile, Profile] {
  const x: Profile = {
    ...a,
    body: { ...a.body },
    ratings: { ...a.ratings },
    mental: { ...a.mental },
  };
  const y: Profile = {
    ...b,
    body: { ...b.body },
    ratings: { ...b.ratings },
    mental: { ...b.mental },
  };
  const g: Group = GROUPS[group];
  for (const f of g.body ?? []) x.body[f] = y.body[f] = (a.body[f] + b.body[f]) / 2;
  for (const f of g.ratings ?? []) x.ratings[f] = y.ratings[f] = (a.ratings[f] + b.ratings[f]) / 2;
  for (const f of g.mental ?? []) x.mental[f] = y.mental[f] = (a.mental[f] + b.mental[f]) / 2;
  if (group === "signature") x.signatureMoves = y.signatureMoves = [];
  return [x, y];
}

export interface Why {
  /** a's win probability with the real profiles. */
  p0: number;
  /** Points of win probability each group is worth to a (negative: to b), largest first. */
  effects: { group: GroupId; effect: number }[];
  /** a's win probability with every group evened at once. */
  pAll: number;
  /** What the factors do together: (p0 − pAll) − the sum of the effects. */
  leftover: number;
}

export function whyFactors(
  a: Profile,
  b: Profile,
  opts: { games?: number; seed: number; onProgress?: (done: number) => void },
): Why {
  // The baseline, one run per group, and everything evened at once.
  const runs = GROUP_IDS.length + 2;
  let done = 0;
  const run = (x: Profile, y: Profile) => {
    const p = winProbability(x, y, { games: opts.games ?? 2_000, seed: opts.seed }).pA;
    opts.onProgress?.(++done / runs);
    return p;
  };
  const p0 = run(a, b);
  const effects = GROUP_IDS.map((group) => {
    const [x, y] = evenOut(a, b, group);
    return { group, effect: p0 - run(x, y) };
  });
  let x = a;
  let y = b;
  for (const group of GROUP_IDS) [x, y] = evenOut(x, y, group);
  const pAll = run(x, y);
  const leftover = p0 - pAll - effects.reduce((s, e) => s + e.effect, 0);
  effects.sort((m, n) => Math.abs(n.effect) - Math.abs(m.effect));
  return { p0, effects, pAll, leftover };
}
