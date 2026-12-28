/** The smooth curves the models are built from (pipelines/nfl/wp/first_down.py, `Curve`). */

/** Cubic pieces: four coefficients per stretch between knots, in its own 0-to-1 position. */
export type Pieces = Float64Array;

/** How many weights a curve with these knots has. */
export const curveSize = (knots: readonly number[]) => knots.length + 1;

function deBoor(t: number[], c: number[], span: number, x: number): number {
  const d = [0, 1, 2, 3].map((j) => c[j + span - 3]!);
  for (let r = 1; r <= 3; r++)
    for (let j = 3; j >= r; j--) {
      const low = t[j + span - 3]!;
      const a = (x - low) / (t[j + 1 + span - r]! - low);
      d[j] = (1 - a) * d[j - 1]! + a * d[j]!;
    }
  return d[3]!;
}

/** Turns a curve's weights (each one a smooth step up) into cubic pieces. */
export function pieces(knots: readonly number[], weights: readonly number[]): Pieces {
  const first = knots[0]!;
  const last = knots[knots.length - 1]!;
  const t = [first, first, first, ...knots, last, last, last];
  let sum = 0;
  const c = [0, ...weights.map((w) => (sum += w))];
  const out = new Float64Array(4 * (knots.length - 1));
  for (let k = 0; k < knots.length - 1; k++) {
    const a = knots[k]!;
    const h = knots[k + 1]! - a;
    const [p0, p1, p2, p3] = [0, 1 / 3, 2 / 3, 1].map((u) => deBoor(t, c, k + 3, a + h * u)) as [
      number,
      number,
      number,
      number,
    ];
    out[4 * k] = p0;
    out[4 * k + 1] = (-11 * p0 + 18 * p1 - 9 * p2 + 2 * p3) / 2;
    out[4 * k + 2] = (18 * p0 - 45 * p1 + 36 * p2 - 9 * p3) / 2;
    out[4 * k + 3] = (-9 * p0 + 27 * p1 - 27 * p2 + 9 * p3) / 2;
  }
  return out;
}

export function at(knots: readonly number[], p: Pieces, value: number): number {
  const n = knots.length - 1;
  const x = Math.min(Math.max(value, knots[0]!), knots[n]!);
  let k = 0;
  while (k < n - 1 && x >= knots[k + 1]!) k++;
  const u = (x - knots[k]!) / (knots[k + 1]! - knots[k]!);
  const i = 4 * k;
  return p[i]! + u * (p[i + 1]! + u * (p[i + 2]! + u * p[i + 3]!));
}

/** Hands out a flat list of weights block by block, in the order the terms are listed. */
export function reader(weights: readonly number[]) {
  let used = 0;
  const take = (n: number) => weights.slice(used, (used += n));
  return {
    curve: (knots: readonly number[]) => pieces(knots, take(curveSize(knots))),
    /** A jump at each lead: the running total by how many have been passed. */
    steps: (count: number) => {
      let sum = 0;
      return [0, ...take(count).map((w) => (sum += w))];
    },
    line: () => take(1)[0]!,
    done: () => used === weights.length,
  };
}

/** How many of a rising list are below `x` (numpy's searchsorted, left). */
export const below = (list: readonly number[], x: number) => {
  let i = 0;
  while (i < list.length && list[i]! < x) i++;
  return i;
};

export const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high);
export const expit = (x: number) => 1 / (1 + Math.exp(-x));
export const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
