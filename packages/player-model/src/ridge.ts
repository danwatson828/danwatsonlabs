import {
  gameScore,
  leagueRates,
  perGameOf,
  project,
  quantile,
  type Backtest,
  type PlayerHistory,
  type Rates,
  type SeasonLine,
} from "./model";

/**
 * Player projection v1 (docs/evals/model-bakeoff.md): ridge regression of next season's Game
 * Score per game on the 3-2-1 projection (model.ts), each of the last three seasons, the shape
 * of a player's box score and his stage of career. Rolling origin, 2016-17 to 2025-26, it missed
 * by 1.81 GS against the 3-2-1 projection's 2.04, better in every season, and came within 0.01
 * of a ridge + XGBoost blend. Only Game Score moves; the box-score line stays the 3-2-1 one.
 *
 * Players with no games last season keep the 3-2-1 projection: every training row has one.
 */

/** Ridge penalty on standardized inputs (sklearn's alpha). Tuned in the bake-off: 3-30 tie. */
export const RIDGE_ALPHA = 10;
/** Training and scoring rows: players with at least this many minutes in the target season. */
export const RIDGE_MIN_MINUTES = 500;

const LAG_STATS = ["gs", "gs36_", "mpg", "gp", "has"] as const;
const SHAPE_STATS = ["pts", "ast", "reb", "tov", "fga", "fta", "fg3m", "stl", "blk", "pf"] as const;

export const RIDGE_FEATURES = [
  "production",
  "prod36",
  ...[1, 2, 3].flatMap((k) => LAG_STATS.map((s) => `${s}${k}`)),
  "traded1",
  ...SHAPE_STATS.map((s) => `${s}36`),
  "ts",
  "years",
  "pick",
  "guard",
  "center",
  // Curvature and career-stage terms: what closed most of the gap to XGBoost.
  "gs1_sq",
  "production_sq",
  "mpg1_sq",
  "years_sq",
  "prod36_sq",
  "prod_x_years",
  "gs1_x_years",
  "mpg1_x_years",
  "lgp1",
  "prod_x_has2",
  "dmpg",
  "dgs",
  "young",
  "old",
] as const;

/** Where a player came from: draft year and pick, and his first season in the data. */
export interface Career {
  draftYear?: number;
  pick?: number;
  firstSeen?: number;
}

/** Years in the league: since the draft, else since first seen; 10 for a veteran already in the
 * data's first season. Capped 0-10. */
export function careerYears(season: number, c: Career | undefined, dataFrom: number): number {
  const y =
    c?.draftYear !== undefined
      ? season - c.draftYear
      : c?.firstSeen !== undefined && c.firstSeen > dataFrom
        ? season - c.firstSeen
        : 10;
  return Math.min(10, Math.max(0, y));
}

/** Each player's draft year, pick and first season, from the draft history and his lines. */
export function careers(
  players: readonly PlayerHistory[],
  picks: readonly { id: number | null; year: number; pick: number }[],
): Map<number, Career> {
  const drafted = new Map<number, { year: number; pick: number }>();
  for (const p of picks) if (p.id) drafted.set(p.id, p);
  return new Map(
    players.map((p) => {
      const d = drafted.get(p.id);
      const seen = p.seasons.map((s) => s.season);
      return [
        p.id,
        {
          draftYear: d?.year,
          pick: d?.pick,
          firstSeen: seen.length ? Math.min(...seen) : undefined,
        },
      ];
    }),
  );
}

const gsPer36 = (s: SeasonLine) => (gameScore(s as unknown as Rates) / s.min) * 36;

/**
 * The inputs for projecting `season`, or undefined without games last season. `dataFrom` is the
 * first season in the data (for counting years).
 */
export function ridgeFeatures(
  p: PlayerHistory,
  season: number,
  league: Rates,
  career: Career | undefined,
  dataFrom: number,
): Record<string, number> | undefined {
  const base = project(p, season, league);
  const last = p.seasons.find((s) => s.season === season - 1);
  if (!base || !last || last.gp <= 0) return undefined;
  const f: Record<string, number> = {};
  f.production = base.gameScore;
  f.prod36 = base.mpg > 0 ? (base.gameScore / base.mpg) * 36 : 0;
  for (const k of [1, 2, 3]) {
    const h = p.seasons.find((s) => s.season === season - k);
    const ok = !!h && h.gp > 0 && h.min > 0;
    f[`has${k}`] = ok ? 1 : 0;
    f[`gs${k}`] = ok ? gameScore(perGameOf(h)) : 0;
    f[`gs36_${k}`] = ok ? gsPer36(h) : 0;
    f[`mpg${k}`] = ok ? h.min / h.gp : 0;
    f[`gp${k}`] = ok ? h.gp : 0;
  }
  f.traded1 = ((last as SeasonLine & { teams?: number }).teams ?? 1) > 1 ? 1 : 0;
  // Skill mix: per-36 rates over the same 3-2-1 seasons, with no pull toward the league.
  const hist = [3, 2, 1]
    .map((w, i) => ({ w, h: p.seasons.find((s) => s.season === season - 1 - i) }))
    .filter((x): x is { w: number; h: SeasonLine } => !!x.h && x.h.gp > 0);
  const wSum = (k: keyof SeasonLine) => hist.reduce((a, { w, h }) => a + w * h[k], 0);
  const wMin = wSum("min");
  for (const s of SHAPE_STATS) f[`${s}36`] = (wSum(s) / wMin) * 36;
  const fga = wSum("fga");
  const fta = wSum("fta");
  f.ts = fga + fta > 0 ? wSum("pts") / (2 * (fga + 0.44 * fta)) : 0.5;
  f.years = careerYears(season, career, dataFrom);
  f.pick = career?.pick ?? 61;
  f.guard = p.position.includes("G") ? 1 : 0;
  f.center = p.position.includes("C") ? 1 : 0;
  for (const c of ["gs1", "production", "mpg1", "years", "prod36"]) f[`${c}_sq`] = f[c]! ** 2;
  f.prod_x_years = f.production * f.years;
  f.gs1_x_years = f.gs1! * f.years;
  f.mpg1_x_years = f.mpg1! * f.years;
  f.lgp1 = Math.log1p(f.gp1!);
  f.prod_x_has2 = f.production * f.has2!;
  f.dmpg = f.mpg1! - f.mpg2! * f.has2!;
  f.dgs = f.gs1! - f.gs2! * f.has2!;
  f.young = f.years <= 2 ? 1 : 0;
  f.old = Math.max(0, f.years - 7);
  return f;
}

export interface RidgeFit {
  alpha: number;
  means: number[];
  scales: number[];
  /** Coefficients on standardized inputs. */
  coef: number[];
  intercept: number;
  n: number;
}

/**
 * Ridge regression as sklearn fits it behind a StandardScaler: inputs standardized (population
 * spread; a constant input gets spread 1), intercept unpenalized, (ZᵀZ + αI)β = Zᵀ(y − ȳ).
 */
export function fitRidge(
  X: readonly (readonly number[])[],
  y: readonly number[],
  alpha: number,
): RidgeFit {
  const n = X.length;
  const k = X[0]?.length ?? 0;
  const means = new Array<number>(k).fill(0);
  const scales = new Array<number>(k).fill(0);
  for (const row of X) for (let j = 0; j < k; j++) means[j]! += row[j]! / n;
  for (const row of X) for (let j = 0; j < k; j++) scales[j]! += (row[j]! - means[j]!) ** 2 / n;
  // A variance inside the rounding error of this two-pass computation is a constant input
  // (scikit-learn's StandardScaler, after Chan, Golub & LeVeque 1983): scale 1, so it gets no
  // weight and a new value at prediction time can't be blown up by a near-zero scale.
  const eps = Number.EPSILON;
  for (let j = 0; j < k; j++) {
    const v = scales[j]!;
    scales[j] = v <= n * eps * v + (n * means[j]! * eps) ** 2 ? 1 : Math.sqrt(v);
  }
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const A = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  const z = new Array<number>(k);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k; j++) z[j] = (X[i]![j]! - means[j]!) / scales[j]!;
    const yi = y[i]! - yMean;
    for (let p = 0; p < k; p++) {
      A[p]![k]! += z[p]! * yi;
      for (let q = p; q < k; q++) A[p]![q]! += z[p]! * z[q]!;
    }
  }
  for (let p = 0; p < k; p++) {
    A[p]![p]! += alpha;
    for (let q = 0; q < p; q++) A[p]![q] = A[q]![p]!;
  }
  // Gauss-Jordan with partial pivoting: k is small.
  for (let p = 0; p < k; p++) {
    let piv = p;
    for (let r = p + 1; r < k; r++) if (Math.abs(A[r]![p]!) > Math.abs(A[piv]![p]!)) piv = r;
    [A[p], A[piv]] = [A[piv]!, A[p]!];
    for (let r = 0; r < k; r++) {
      if (r === p || A[r]![p] === 0) continue;
      const f = A[r]![p]! / A[p]![p]!;
      for (let q = p; q <= k; q++) A[r]![q]! -= f * A[p]![q]!;
    }
  }
  const coef = A.map((row, p) => (row[p] ? row[k]! / row[p]! : 0));
  return { alpha, means, scales, coef, intercept: yMean, n };
}

export const predictRidge = (fit: RidgeFit, x: readonly number[]) =>
  x.reduce((s, v, j) => s + ((v - fit.means[j]!) / fit.scales[j]!) * fit.coef[j]!, fit.intercept);

export interface RidgeRow {
  id: number;
  season: number;
  x: number[];
  /** Game Score per game that season. */
  actual: number;
  /** The 3-2-1 projection, and last season's Game Score: the two baselines. */
  production: number;
  last: number;
}

/**
 * Projection rows for each season in `seasons`: every player with games the season before and at
 * least `minMinutes` that season. These are what the model trains and is scored on.
 */
export function ridgeRows(
  players: readonly PlayerHistory[],
  seasons: readonly number[],
  careerOf: ReadonlyMap<number, Career>,
  dataFrom: number,
  minMinutes = RIDGE_MIN_MINUTES,
): RidgeRow[] {
  const rows: RidgeRow[] = [];
  for (const season of seasons) {
    const league = leagueRates(players as PlayerHistory[], [season - 1, season - 2, season - 3]);
    for (const p of players) {
      const actual = p.seasons.find((s) => s.season === season);
      if (!actual || actual.min < minMinutes || actual.gp <= 0) continue;
      const f = ridgeFeatures(p, season, league, careerOf.get(p.id), dataFrom);
      if (!f) continue;
      rows.push({
        id: p.id,
        season,
        x: RIDGE_FEATURES.map((k) => f[k]!),
        actual: gameScore(perGameOf(actual)),
        production: f.production!,
        last: f.gs1!,
      });
    }
  }
  return rows;
}

export const fitRidgeRows = (rows: readonly RidgeRow[], alpha = RIDGE_ALPHA) =>
  fitRidge(
    rows.map((r) => r.x),
    rows.map((r) => r.actual),
    alpha,
  );

/** Ridge's misses on `season`, fitted only on `rows` from earlier seasons. Same shape as backtest. */
export function ridgeBacktest(rows: readonly RidgeRow[], season: number, alpha = RIDGE_ALPHA) {
  const fit = fitRidgeRows(
    rows.filter((r) => r.season < season),
    alpha,
  );
  const test = rows.filter((r) => r.season === season);
  const errs = test.map((r) => r.actual - predictRidge(fit, r.x));
  return summarizeMisses(season, errs, test);
}

/** Ridge backtests for several seasons with the misses pooled (each season fitted on the ones before). */
export function pooledRidgeBacktest(
  rows: readonly RidgeRow[],
  seasons: readonly number[],
  alpha = RIDGE_ALPHA,
): Backtest & { seasons: number[]; production: number } {
  const errs: number[] = [];
  const test: RidgeRow[] = [];
  for (const s of seasons) {
    const fit = fitRidgeRows(
      rows.filter((r) => r.season < s),
      alpha,
    );
    for (const r of rows.filter((x) => x.season === s)) {
      errs.push(r.actual - predictRidge(fit, r.x));
      test.push(r);
    }
  }
  return { ...summarizeMisses(Math.max(...seasons), errs, test), seasons: [...seasons] };
}

function summarizeMisses(season: number, errs: number[], test: readonly RidgeRow[]) {
  const mae = (xs: number[]) => xs.reduce((s, x) => s + Math.abs(x), 0) / Math.max(1, xs.length);
  return {
    season,
    n: errs.length,
    modelMae: mae(errs),
    baselineMae: mae(test.map((r) => r.actual - r.last)),
    /** The 3-2-1 projection on the same players: what ridge replaced. */
    production: mae(test.map((r) => r.actual - r.production)),
    modelRmse: Math.sqrt(errs.reduce((s, x) => s + x * x, 0) / Math.max(1, errs.length)),
    p10: quantile(errs, 0.1),
    p90: quantile(errs, 0.9),
    errors: errs,
  };
}
