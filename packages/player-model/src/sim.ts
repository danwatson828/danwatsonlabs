/**
 * Season simulation (docs/evals/season-sim-v0.md). Each run plays one season for every team:
 *
 * 1. Each rotation player's Game Score is his projection plus an error drawn from the
 *    projection's own backtest misses (a bootstrap, so the spread is the one the model
 *    actually showed, not an assumed bell curve).
 * 2. The rotation's total maps to a net rating (a line fitted on real seasons), plus that
 *    line's own scatter, drawn from a normal with its residual spread.
 * 3. Net rating maps to expected wins (a second fitted line), and the 82 games are played
 *    as coin flips at that win rate, so even a known team's record varies like real ones do.
 * 4. Teams are ranked by wins inside each conference (ties broken at random): seeds 1–6 make
 *    the playoffs, 7–10 the play-in (NBA play-in format since 2020-21).
 *
 * Seeded, so a run can be repeated exactly. Pure arithmetic; no data inside.
 */

/** Mulberry32: a small, fast, seedable generator. Returns floats in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface LineFit {
  a: number;
  b: number;
  r2: number;
  /** Standard deviation of the residuals (n − 2 degrees of freedom). */
  residSd: number;
  n: number;
}

/** Ordinary least squares: y = a + b·x. */
export function fitLine(xs: number[], ys: number[]): LineFit {
  const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
    syy += (ys[i]! - my) ** 2;
  }
  const b = sxx === 0 ? 0 : sxy / sxx;
  const a = my - b * mx;
  const sse = xs.reduce((s, x, i) => s + (ys[i]! - (a + b * x)) ** 2, 0);
  return {
    a,
    b,
    r2: syy === 0 ? 1 : 1 - sse / syy,
    residSd: n > 2 ? Math.sqrt(sse / (n - 2)) : 0,
    n,
  };
}

/**
 * Roster strength with minutes as the limit: players in order of projected Game Score, each
 * counted for the share of his projected minutes that still fit in 240 a game. An alternative
 * to summing the top 8, checked in the model lab.
 */
export function minutesCapped(players: { gs: number; mpg: number }[], minutes = 240): number {
  let left = minutes;
  let total = 0;
  for (const p of [...players].sort((a, b) => b.gs - a.gs)) {
    if (left <= 0 || p.mpg <= 0) continue;
    const used = Math.min(p.mpg, left);
    total += p.gs * (used / p.mpg);
    left -= used;
  }
  return total;
}

/**
 * The scatter left in a strength → net rating fit once player misses are accounted for. The
 * fit's residuals already contain the projection misses of the players summed into strength,
 * so a simulation that draws those misses must only add the rest, or it counts them twice:
 * var(rest) = residSd² − b² · size · var(miss), floored at 0 (misses assumed independent).
 */
export function extraScatter(
  fit: { b: number; residSd: number },
  errors: number[],
  size: number,
): number {
  const mean = errors.reduce((a, e) => a + e, 0) / errors.length;
  const v = errors.reduce((a, e) => a + (e - mean) ** 2, 0) / errors.length;
  return Math.sqrt(Math.max(0, fit.residSd ** 2 - fit.b ** 2 * size * v));
}

export interface SimTeam {
  code: string;
  conference: string;
  /** Projected Game Score per game of each rotation player. */
  rotation: number[];
}

export interface SimModel {
  /** Backtest misses (actual minus projected Game Score), drawn per player per run. */
  errors: number[];
  /** Rotation total → net rating. */
  toNet: { a: number; b: number; residSd: number };
  /** Net rating → wins over a full season. */
  toWins: { a: number; b: number };
  games?: number;
}

export interface SimTeamResult {
  code: string;
  conference: string;
  /** Wins with every input at its projection, before any randomness. */
  expected: number;
  mean: number;
  p10: number;
  p50: number;
  p90: number;
  /** Share of runs finishing 1–6 / 7–10 / 11+ in the conference. */
  playoff: number;
  playIn: number;
  miss: number;
  /** Runs ending on each win total, 0 to `games`. */
  histogram: number[];
}

export interface SimResult {
  runs: number;
  seed: number;
  games: number;
  teams: SimTeamResult[];
}

function quantileFromHistogram(h: number[], runs: number, q: number) {
  const target = q * runs;
  let seen = 0;
  for (let w = 0; w < h.length; w++) {
    seen += h[w]!;
    if (seen >= target) return w;
  }
  return h.length - 1;
}

export function simulateLeague(
  teams: SimTeam[],
  model: SimModel,
  opts: { runs: number; seed: number },
): SimResult {
  const games = model.games ?? 82;
  const rand = rng(opts.seed);
  const normal = () => {
    // Box–Muller.
    const u = 1 - rand();
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const clampWins = (w: number) => Math.min(games, Math.max(0, w));
  const expectedWins = (strength: number) =>
    clampWins(model.toWins.a + model.toWins.b * (model.toNet.a + model.toNet.b * strength));

  const hist = teams.map(() => new Array<number>(games + 1).fill(0));
  const sums = teams.map(() => 0);
  const playoff = teams.map(() => 0);
  const playIn = teams.map(() => 0);
  const confs = [...new Set(teams.map((t) => t.conference))];
  const wins = new Array<number>(teams.length);
  const tiebreak = new Array<number>(teams.length);
  const errs = model.errors.length ? model.errors : [0];

  for (let r = 0; r < opts.runs; r++) {
    for (let i = 0; i < teams.length; i++) {
      let strength = 0;
      for (const gs of teams[i]!.rotation) strength += gs + errs[Math.floor(rand() * errs.length)]!;
      const net = model.toNet.a + model.toNet.b * strength + model.toNet.residSd * normal();
      const p = clampWins(model.toWins.a + model.toWins.b * net) / games;
      let w = 0;
      for (let g = 0; g < games; g++) if (rand() < p) w++;
      wins[i] = w;
      tiebreak[i] = rand();
      hist[i]![w]!++;
      sums[i]! += w;
    }
    for (const c of confs) {
      const order = teams
        .map((t, i) => i)
        .filter((i) => teams[i]!.conference === c)
        .sort((x, y) => wins[y]! - wins[x]! || tiebreak[y]! - tiebreak[x]!);
      order.forEach((i, seed) => {
        if (seed < 6) playoff[i]!++;
        else if (seed < 10) playIn[i]!++;
      });
    }
  }

  return {
    runs: opts.runs,
    seed: opts.seed,
    games,
    teams: teams.map((t, i) => ({
      code: t.code,
      conference: t.conference,
      expected: expectedWins(t.rotation.reduce((a, b) => a + b, 0)),
      mean: sums[i]! / opts.runs,
      p10: quantileFromHistogram(hist[i]!, opts.runs, 0.1),
      p50: quantileFromHistogram(hist[i]!, opts.runs, 0.5),
      p90: quantileFromHistogram(hist[i]!, opts.runs, 0.9),
      playoff: playoff[i]! / opts.runs,
      playIn: playIn[i]! / opts.runs,
      miss: 1 - (playoff[i]! + playIn[i]!) / opts.runs,
      histogram: hist[i]!,
    })),
  };
}
