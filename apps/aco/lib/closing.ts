/**
 * How often ACOs behind their peers' top quarter caught up: docs/methods/aco-gap-closing.md.
 * Counts only. Nothing here changes a dollar, a rank or a target.
 */

export interface Cell {
  starts: number;
  left: number;
  followed: number;
  reached: number;
  shown?: boolean;
}

export interface LeverClosing {
  passes: boolean;
  horizons: Record<"1" | "2" | "3", { bands: Cell[] }>;
}

export interface Closing {
  bands: number[];
  levers: Record<string, LeverClosing>;
  every_lever: {
    horizons: Record<
      "1" | "2" | "3",
      Cell & { beyond_chance?: { backward_reached_share: number } }
    >;
  };
  shown_beside_upside: boolean;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const LATER = { "2": "Two", "3": "Three" } as const;

export function bandOf(gap: number, bands: number[]): number {
  return bands.filter((b) => gap >= b).length;
}

export function bandLabel(i: number, bands: number[]): string {
  if (i === 0) return `under ${pct(bands[0]!)}`;
  if (i === bands.length) return `${pct(bands[i - 1]!)} or more`;
  return `${pct(bands[i - 1]!)} to ${pct(bands[i]!)}`;
}

/**
 * "Of 376 ACOs 10% to 20% behind in PY2022–24, 6 were at the top quarter a year later and 45 had
 * left. Three years on: 2 of 129, with 39 gone." Null where the rules don't allow a figure.
 */
export function caughtUp(gap: number, lever: LeverClosing | undefined, bands: number[]) {
  if (!lever?.passes || !(gap > 0)) return null;
  const i = bandOf(gap, bands);
  const one = lever.horizons["1"].bands[i]!;
  if (!one.shown) return null;
  const text = `Of ${one.starts.toLocaleString("en-US")} ACOs ${bandLabel(i, bands)} behind in PY2022–24, ${one.reached} ${one.reached === 1 ? "was" : "were"} at the top quarter a year later and ${one.left} had left.`;
  const h = (["3", "2"] as const).find((k) => lever.horizons[k].bands[i]!.shown);
  if (!h) return text;
  const c = lever.horizons[h].bands[i]!;
  return `${text} ${LATER[h]} years on: ${c.reached} of ${c.starts.toLocaleString("en-US")}, with ${c.left} gone.`;
}

/** "Under 1% of ACOs behind got there within a year." Null unless every lever passed. */
export function everyLever(closing: Closing): string | null {
  if (!closing.shown_beside_upside) return null;
  const c = closing.every_lever.horizons["1"];
  const share = c.reached / c.followed;
  return `${share < 0.01 ? "Under 1%" : pct(share)} of ACOs behind got there within a year`;
}
