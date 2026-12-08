/**
 * Stat-level reads for the player pages: shooting splits, where a number ranks against a pool of
 * players, and a projected range for every box score stat, set from the projection's own misses.
 */
import { leagueRates, project, quantile, RATE_STATS, type PlayerHistory } from "./model";

export interface ShotTotals {
  pts: number;
  fgm: number;
  fga: number;
  fg3m: number;
  fg3a: number;
  ftm: number;
  fta: number;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : undefined);

/**
 * Shooting splits, by the Basketball-Reference glossary: TS% = PTS / (2 × (FGA + 0.44 × FTA)),
 * eFG% = (FG + 0.5 × 3P) / FGA, 3PA rate = 3PA / FGA, FT rate = FTA / FGA. Undefined with no
 * attempts.
 */
export function shooting(t: ShotTotals) {
  return {
    fgPct: ratio(t.fgm, t.fga),
    fg3Pct: ratio(t.fg3m, t.fg3a),
    ftPct: ratio(t.ftm, t.fta),
    tsPct: ratio(t.pts, 2 * (t.fga + 0.44 * t.fta)),
    efgPct: ratio(t.fgm + 0.5 * t.fg3m, t.fga),
    fg3aRate: ratio(t.fg3a, t.fga),
    ftRate: ratio(t.fta, t.fga),
  };
}

/** Percent of the pool below `value`, ties counted half, 0–100. Undefined for an empty pool. */
export function percentileOf(value: number, pool: number[]): number | undefined {
  if (pool.length === 0) return undefined;
  let below = 0;
  let ties = 0;
  for (const x of pool) {
    if (x < value) below++;
    else if (x === value) ties++;
  }
  return Math.round((100 * (below + ties / 2)) / pool.length);
}

export type PositionGroup = "G" | "F" | "C";

/** Guard, forward or center, by the first letter of the listed position (G-F is a guard). */
export function positionGroup(position: string): PositionGroup | undefined {
  const c = position.trim().charAt(0).toUpperCase();
  return c === "G" || c === "F" || c === "C" ? c : undefined;
}

/** The box score stats with projected ranges, plus minutes per game. */
export const PROJECTED_STATS = [...RATE_STATS, "mpg"] as const;
export type ProjectedStat = (typeof PROJECTED_STATS)[number];
export type StatMisses = Record<ProjectedStat, number[]>;

/** Count stats vary about as much as their square root; the +1 keeps tiny projections sane. */
const scale = (projected: number) => Math.sqrt(Math.max(0, projected) + 1);

/**
 * Project `season` from the seasons before it, as the app does, and record each stat's miss per
 * game, divided by the square root of the projection, so one set of misses fits a 5-point and a
 * 25-point scorer. Same players as the Game Score backtest: `minMinutes` in the season and a
 * season the year before.
 */
export function statMisses(players: PlayerHistory[], season: number, minMinutes = 500): StatMisses {
  const league = leagueRates(players, [season - 1, season - 2, season - 3]);
  const out = Object.fromEntries(PROJECTED_STATS.map((k) => [k, [] as number[]])) as StatMisses;
  for (const p of players) {
    const actual = p.seasons.find((s) => s.season === season);
    if (!actual || actual.min < minMinutes || actual.gp <= 0) continue;
    const proj = project(p, season, league);
    if (!proj || proj.lastGameScore === undefined) continue;
    for (const k of RATE_STATS)
      out[k].push((actual[k] / actual.gp - proj.perGame[k]) / scale(proj.perGame[k]));
    out.mpg.push((actual.min / actual.gp - proj.mpg) / scale(proj.mpg));
  }
  return out;
}

/** statMisses over several seasons, pooled. */
export function pooledMisses(
  players: PlayerHistory[],
  seasons: number[],
  minMinutes = 500,
): StatMisses {
  const out = Object.fromEntries(PROJECTED_STATS.map((k) => [k, [] as number[]])) as StatMisses;
  for (const season of seasons) {
    const m = statMisses(players, season, minMinutes);
    for (const k of PROJECTED_STATS) out[k].push(...m[k]);
  }
  return out;
}

/** The range a projection's own misses put around it: 10th to 90th percentile by default. */
export function statRange(projected: number, misses: number[], lo = 0.1, hi = 0.9) {
  const s = scale(projected);
  return {
    low: Math.max(0, projected + quantile(misses, lo) * s),
    high: Math.max(0, projected + quantile(misses, hi) * s),
  };
}

/** Share of misses inside [low, high]. Undefined with no misses. */
export function coverageOf(misses: number[], low: number, high: number): number | undefined {
  if (misses.length === 0) return undefined;
  return misses.filter((m) => m >= low && m <= high).length / misses.length;
}

/**
 * The Wilson score interval for a rate: `hits` of `n` (Wilson 1927, JASA 22:209-212). Unlike the
 * plain normal interval it stays inside 0 to 1 and holds up with few cases or rates near 0 or 1
 * (Brown, Cai & DasGupta 2001, Statistical Science 16:101-133). z = 1.645 gives 90%.
 */
export function wilson(hits: number, n: number, z = 1.645): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 };
  const p = hits / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

export interface CalibrationBin {
  /** The bin's edges: forecasts from `lo` up to (not including) `hi`; the last bin takes `hi`. */
  lo: number;
  hi: number;
  n: number;
  hits: number;
  /** Average forecast in the bin, and the share that happened, with its Wilson interval. */
  predicted: number;
  observed: number;
  low: number;
  high: number;
}

/**
 * Calibration (reliability): forecasts grouped by their odds, each group's average forecast set
 * against how often the event happened. An honest forecast's events happen at its odds: about
 * 30% of its 30% calls come true. Bins with nothing in them are left out.
 */
export function calibration(
  rows: readonly { p: number; hit: boolean }[],
  edges: readonly number[],
  z = 1.645,
): CalibrationBin[] {
  const last = edges.length - 2;
  return edges.slice(0, -1).flatMap((lo, k) => {
    const hi = edges[k + 1]!;
    const inBin = rows.filter((r) => r.p >= lo && (r.p < hi || (k === last && r.p <= hi)));
    if (!inBin.length) return [];
    const hits = inBin.filter((r) => r.hit).length;
    const n = inBin.length;
    return [
      {
        lo,
        hi,
        n,
        hits,
        predicted: inBin.reduce((a, r) => a + r.p, 0) / n,
        observed: hits / n,
        ...wilson(hits, n, z),
      },
    ];
  });
}
