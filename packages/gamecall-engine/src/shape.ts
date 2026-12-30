/**
 * How sure the model is about one option's chance to win, as a shape to draw. It says nothing new:
 * the middle 90% of the shape is exactly the 90% range the page gives in words.
 */
import { jointRanges, type Range, type Row } from "./summary";

export interface Shape {
  /** The curve, left to right: a chance of winning and a height, where the tallest is 1. */
  points: [chance: number, height: number][];
  /** The chance that `share` of the shape sits below: 0.05 and 0.95 are the ends of the range. */
  at: (share: number) => number;
}

const STEPS = 400;
/** 90% of a normal curve is within this many of its standard deviations. */
const WITHIN = 1.645;
/** How much of each tail is too thin to draw. */
const TAIL = 0.002;
const hold = (p: number) => Math.min(Math.max(p, 0), 1);

/** Heights of a smooth curve through the refits: a normal bump of the same width on each. */
function smooth(wins: readonly number[], xs: readonly number[], width: number): number[] {
  return xs.map((x) => wins.reduce((sum, w) => sum + Math.exp(-0.5 * ((x - w) / width) ** 2), 0));
}
const peaks = (heights: readonly number[]) =>
  heights.filter((h, i) => h > (heights[i - 1] ?? 0) && h >= (heights[i + 1] ?? 0)).length;

/**
 * 50 refits, plus the room the range leaves for mistakes they all share.
 *
 * The refits alone would look too sure, so each one's bump is widened by the margin. That still
 * comes out narrower than the range, which adds the margin on top of the refits' own 90%. So the
 * curve is then stretched until its 5% and 95% points are the ends of the range.
 *
 * Past 0% or 100% there's nothing to draw, so there it stops, like the range does.
 *
 * Two bumps in 50 refits are more likely chance than a finding, so it's smoothed until one is left.
 */
export function shapeOf({ wins, margin }: Pick<Row, "wins" | "margin">): Shape | null {
  if (!wins) return null;
  const mean = wins.reduce((a, b) => a + b, 0) / wins.length;
  const sd = Math.sqrt(wins.reduce((a, b) => a + (b - mean) ** 2, 0) / wins.length);
  const [inner, outer] = jointRanges([wins])[0]!;
  const range: Range = [inner - margin, outer + margin];

  let width = Math.max(Math.hypot(1.06 * sd * wins.length ** -0.2, margin / WITHIN), 1e-9);
  let xs: number[];
  let heights: number[];
  for (; ; width *= 1.1) {
    const from = Math.min(...wins) - 4 * width;
    const step = (Math.max(...wins) + 4 * width - from) / STEPS;
    xs = Array.from({ length: STEPS + 1 }, (_, i) => from + i * step);
    heights = smooth(wins, xs, width);
    if (peaks(heights) <= 1) break;
  }

  const below = [0];
  for (let i = 1; i <= STEPS; i++) below.push(below[i - 1]! + heights[i - 1]! + heights[i]!);
  const total = below[STEPS]!;
  /** Where on the unstretched curve `share` of it is to the left. */
  const raw = (share: number) => {
    const want = share * total;
    const i = Math.max(
      1,
      below.findIndex((b) => b >= want),
    );
    const part = (want - below[i - 1]!) / (below[i]! - below[i - 1]!);
    return xs[i - 1]! + part * (xs[i]! - xs[i - 1]!);
  };
  const [low, high] = [raw(0.05), raw(0.95)];
  const stretch = (range[1] - range[0]) / (high - low);
  const place = (x: number) => range[0] + (x - low) * stretch;

  const most = Math.max(...heights);
  const [first, last] = [raw(TAIL), raw(1 - TAIL)];
  const points = xs.flatMap((x, i): Shape["points"] =>
    x >= first && x <= last ? [[place(x), heights[i]! / most]] : [],
  );
  return { points: within(points), at: (share) => hold(place(raw(share))) };
}

/** The curve cut off at 0% and 100%, as the ranges are: nobody's chance is past either. */
function within(points: Shape["points"]): Shape["points"] {
  const inside = points.filter(([p]) => p > 0 && p < 1);
  for (const wall of [0, 1]) {
    const i = points.findIndex(([p], j) => j > 0 && points[j - 1]![0] < wall !== p < wall);
    if (i < 0) continue;
    const [[a, h], [b, k]] = [points[i - 1]!, points[i]!];
    const edge: [number, number] = [wall, h + ((k - h) * (wall - a)) / (b - a)];
    if (wall) inside.push(edge);
    else inside.unshift(edge);
  }
  return inside;
}
