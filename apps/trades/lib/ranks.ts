/** Shared by server and client components: how to read and shade a percentile rank. */

/** How far a rank sits from the middle, as a signed share: + is good for him, − is bad. */
export function goodness(pct: number | undefined, better: "high" | "low" | undefined) {
  if (pct === undefined || !better) return undefined;
  const d = (pct - 50) / 50;
  return better === "high" ? d : -d;
}

/**
 * Diverging shade on the chart series pair: blue for better than the league, orange for worse,
 * no fill near the middle. Text stays ink; the shade is a second cue next to the numbers.
 */
export function shade(g: number | undefined) {
  if (g === undefined || Math.abs(g) < 0.2) return undefined;
  const mix = Math.round(Math.min(1, (Math.abs(g) - 0.2) / 0.8) * 30 + 6);
  return `color-mix(in oklab, var(${g > 0 ? "--series-1" : "--series-2"}) ${mix}%, transparent)`;
}

/** The bar color for a rank: blue good, orange bad, grey when neither way is better. */
export const tone = (g: number | undefined) =>
  g === undefined ? "var(--subtle)" : g >= 0 ? "var(--series-1)" : "var(--series-2)";

export const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};
