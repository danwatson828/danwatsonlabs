/** One ACO's figure in one performance period, beside the typical ACO's that period. */
export interface SeriesPoint {
  period: string;
  label: string;
  value: number | null;
  /** The median across every ACO that reported that period. */
  typical: number | null;
}

/** PY2019 has two overlapping periods; they get names a reader can tell apart. */
export const periodLabel = (period: string) =>
  period === "2019A" ? "2019, from July" : period === "2019" ? "2019, from Jan" : period;

export interface SeriesSummary {
  /** Periods with a figure. */
  years: number;
  best: SeriesPoint | null;
  worst: SeriesPoint | null;
  latest: SeriesPoint | null;
  previous: SeriesPoint | null;
  /** Periods where it beat the typical ACO, of those where both are known. */
  beatTypical: number;
  compared: number;
}

/**
 * What a reader asks of a run of years: how many, the best and worst, the last two, and how often it
 * beat the typical ACO. `better` says which way is good; null means neither, so there is no best.
 */
export function summarize(
  points: SeriesPoint[],
  better: "higher" | "lower" | null,
  through?: string,
): SeriesSummary {
  const cut =
    through === undefined ? points.length : points.findIndex((p) => p.period === through) + 1;
  const known = points.slice(0, cut || points.length).filter((p) => p.value !== null);
  const sign = better === "lower" ? -1 : 1;
  const ranked = better ? [...known].sort((a, b) => sign * (b.value! - a.value!)) : [];
  const both = known.filter((p) => p.typical !== null);
  return {
    years: known.length,
    best: ranked[0] ?? null,
    worst: ranked.length > 1 ? ranked.at(-1)! : null,
    latest: known.at(-1) ?? null,
    previous: known.at(-2) ?? null,
    beatTypical: better ? both.filter((p) => sign * (p.value! - p.typical!) > 0).length : 0,
    compared: both.length,
  };
}
