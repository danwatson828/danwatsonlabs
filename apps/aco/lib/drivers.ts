import { median } from "./peers";

export interface Point {
  id: string;
  name: string;
  x: number;
  y: number;
  /** 10% or more of its people live in nursing homes (docs/methods/aco-case-mix.md). */
  nursingHome: boolean;
}
export interface Estimate {
  estimate: number;
  low: number;
  high: number;
}

/** Half the 16th-to-84th percentile spread of yearly change, in units of the rate itself. */
export const typicalMove = (quantiles: number[], medianRate: number): number =>
  ((quantiles[84]! - quantiles[16]!) / 2) * medianRate;

export const times = (c: Estimate, factor: number): Estimate => ({
  estimate: c.estimate * factor,
  low: c.low * factor,
  high: c.high * factor,
});

/** Median x and y of each tenth of ACOs, ordered by x. */
export function tenths(points: { x: number; y: number }[]): { x: number; y: number }[] {
  const sorted = points.toSorted((a, b) => a.x - b.x);
  return Array.from({ length: 10 }, (_, i) =>
    sorted.slice(Math.floor((i * sorted.length) / 10), Math.floor(((i + 1) * sorted.length) / 10)),
  )
    .filter((g) => g.length > 0)
    .map((g) => ({ x: median(g.map((p) => p.x))!, y: median(g.map((p) => p.y))! }));
}

/** Least squares through every point. */
export function line(points: { x: number; y: number }[]): { slope: number; intercept: number } {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const sxx = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const slope = sxx === 0 ? 0 : points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
  return { slope, intercept: my - slope * mx };
}
