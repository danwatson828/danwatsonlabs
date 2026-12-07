/**
 * Player projection v0 (docs/methods/nba-projections-plan.md): a weighted three-season history
 * of per-minute production, pulled toward league average, times minutes per game from his latest
 * season. The age curve is in aging.ts.
 * Value measure: Hollinger's Game Score, per game (ADR-006).
 */

export interface SeasonLine {
  /** Start year: 2025 is 2025-26. */
  season: number;
  gp: number;
  min: number;
  pts: number;
  reb: number;
  oreb: number;
  dreb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  pf: number;
  fg3m: number;
  fga: number;
  fta: number;
  fgm: number;
  ftm: number;
}

export interface PlayerHistory {
  id: number;
  name: string;
  position: string;
  team: string;
  seasons: SeasonLine[];
}

export const RATE_STATS = [
  "pts",
  "reb",
  "oreb",
  "dreb",
  "ast",
  "stl",
  "blk",
  "tov",
  "pf",
  "fg3m",
  "fga",
  "fta",
  "fgm",
  "ftm",
] as const;
export type RateStat = (typeof RATE_STATS)[number];
export type Rates = Record<RateStat, number>;

/** Most recent season first. */
export const SEASON_WEIGHTS = [3, 2, 1];
/** Minutes of league-average play added to every player's history. */
export const PRIOR_MINUTES = 500;

/**
 * Hollinger's Game Score: PTS + 0.4 FG − 0.7 FGA − 0.4 (FTA − FT) + 0.7 ORB + 0.3 DRB + STL
 * + 0.7 AST + 0.7 BLK − 0.4 PF − TOV. Works on a game, a per-game average or a total.
 */
export function gameScore(l: Rates): number {
  return (
    l.pts +
    0.4 * l.fgm -
    0.7 * l.fga -
    0.4 * (l.fta - l.ftm) +
    0.7 * l.oreb +
    0.3 * l.dreb +
    l.stl +
    0.7 * l.ast +
    0.7 * l.blk -
    0.4 * l.pf -
    l.tov
  );
}

const zeroRates = (): Rates => Object.fromEntries(RATE_STATS.map((k) => [k, 0])) as Rates;

/** League per-minute rates over the given seasons. */
export function leagueRates(players: PlayerHistory[], seasons: number[]): Rates {
  const tot = zeroRates();
  let min = 0;
  for (const p of players)
    for (const s of p.seasons)
      if (seasons.includes(s.season)) {
        min += s.min;
        for (const k of RATE_STATS) tot[k] += s[k];
      }
  for (const k of RATE_STATS) tot[k] = min > 0 ? tot[k] / min : 0;
  return tot;
}

export interface Projection {
  id: number;
  name: string;
  position: string;
  team: string;
  season: number;
  mpg: number;
  games: number;
  perGame: Rates;
  /** Game Score per game. */
  gameScore: number;
  /** Seasons of history used, most recent first. */
  seasonsUsed: number[];
  /** Game Score per game in the most recent season used, if any. */
  lastGameScore?: number;
}

/** Project a player's season from the three before it. Returns undefined with no minutes in them. */
export function project(p: PlayerHistory, season: number, league: Rates): Projection | undefined {
  const history = SEASON_WEIGHTS.map((w, i) => ({
    w,
    line: p.seasons.find((s) => s.season === season - 1 - i),
  })).filter((h): h is { w: number; line: SeasonLine } => !!h.line && h.line.gp > 0);
  const wMin = history.reduce((a, h) => a + h.w * h.line.min, 0);
  if (wMin <= 0) return undefined;

  const wGp = history.reduce((a, h) => a + h.w * h.line.gp, 0);
  const wSum = history.reduce((a, h) => a + h.w, 0);
  const last = history[0]!.line;
  // Minutes follow his latest role, not a three-season average: coaches change roles faster than
  // per-minute skill moves, and on 2016-17 to 2025-26 this cut the Game Score miss from 2.10 to
  // 2.04 (repeating last season: 2.05).
  const mpg = last.min / last.gp;
  const games = Math.min(82, wGp / wSum);

  const perGame = zeroRates();
  for (const k of RATE_STATS) {
    const wStat = history.reduce((a, h) => a + h.w * h.line[k], 0);
    perGame[k] = ((wStat + PRIOR_MINUTES * league[k]) / (wMin + PRIOR_MINUTES)) * mpg;
  }

  return {
    id: p.id,
    name: p.name,
    position: p.position,
    team: p.team,
    season,
    mpg,
    games,
    perGame,
    gameScore: gameScore(perGame),
    seasonsUsed: history.map((h) => h.line.season),
    lastGameScore: last.season === season - 1 ? gameScore(perGameOf(last)) : undefined,
  };
}

export function perGameOf(s: SeasonLine): Rates {
  const r = zeroRates();
  for (const k of RATE_STATS) r[k] = s.gp > 0 ? s[k] / s.gp : 0;
  return r;
}

export interface Backtest {
  season: number;
  /** Players with a projection, a prior season and at least `minMinutes` in the target season. */
  n: number;
  modelMae: number;
  /** Naive baseline: last season's Game Score per game. */
  baselineMae: number;
  modelRmse: number;
  /** 10th and 90th percentile of actual − projected, for ranges. */
  p10: number;
  p90: number;
  /** Every miss (actual − projected), one per player: the raw material for ranges and simulation. */
  errors: number[];
}

/** Linear-interpolated quantile, q in [0, 1]. */
export const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo]! + (s[Math.ceil(i)]! - s[lo]!) * (i - lo);
};

/**
 * Project `season` from the seasons before it and compare with what happened. `adjust`, if given,
 * changes each projection before scoring (the age curve uses it).
 */
export function backtest(
  players: PlayerHistory[],
  season: number,
  minMinutes = 500,
  adjust?: (p: PlayerHistory, proj: Projection) => Projection,
): Backtest {
  return summarize(season, missesIn(players, season, minMinutes, adjust));
}

/**
 * Backtests for several seasons with the misses pooled, so a range rests on thousands of misses
 * instead of one season's few hundred. `adjustFor(season)` gives each season its own age curve,
 * fitted only on seasons before it.
 */
export function pooledBacktest(
  players: PlayerHistory[],
  seasons: number[],
  minMinutes = 500,
  adjustFor?: (season: number) => (p: PlayerHistory, proj: Projection) => Projection,
): Backtest & { seasons: number[] } {
  const all = { errs: [] as number[], base: [] as number[] };
  for (const season of seasons) {
    const m = missesIn(players, season, minMinutes, adjustFor?.(season));
    all.errs.push(...m.errs);
    all.base.push(...m.base);
  }
  return { ...summarize(Math.max(...seasons), all), seasons: [...seasons] };
}

function missesIn(
  players: PlayerHistory[],
  season: number,
  minMinutes: number,
  adjust?: (p: PlayerHistory, proj: Projection) => Projection,
) {
  const league = leagueRates(players, [season - 1, season - 2, season - 3]);
  const errs: number[] = [];
  const base: number[] = [];
  for (const p of players) {
    const actual = p.seasons.find((s) => s.season === season);
    if (!actual || actual.min < minMinutes) continue;
    const raw = project(p, season, league);
    if (!raw || raw.lastGameScore === undefined) continue;
    const proj = adjust ? adjust(p, raw) : raw;
    const a = gameScore(perGameOf(actual));
    errs.push(a - proj.gameScore);
    base.push(a - raw.lastGameScore);
  }
  return { errs, base };
}

function summarize(season: number, { errs, base }: { errs: number[]; base: number[] }): Backtest {
  const mae = (xs: number[]) => xs.reduce((s, x) => s + Math.abs(x), 0) / xs.length;
  return {
    season,
    n: errs.length,
    modelMae: mae(errs),
    baselineMae: mae(base),
    modelRmse: Math.sqrt(errs.reduce((s, x) => s + x * x, 0) / errs.length),
    p10: quantile(errs, 0.1),
    p90: quantile(errs, 0.9),
    errors: errs,
  };
}

export interface RosterStrength {
  team: string;
  /** Sum of projected Game Score per game of the team's top players by projected minutes. */
  strength: number;
  players: Projection[];
}

/**
 * Talent on each roster: the top `topN` players by projected minutes per game, summed. A rough
 * read on next season, not a win forecast: it ignores fit, depth past `topN` and coaching.
 */
export function rosterStrength(projections: Projection[], topN = 8): RosterStrength[] {
  const byTeam = new Map<string, Projection[]>();
  for (const p of projections) {
    if (!p.team) continue;
    byTeam.set(p.team, [...(byTeam.get(p.team) ?? []), p]);
  }
  return [...byTeam.entries()]
    .map(([team, ps]) => {
      const players = [...ps].sort((a, b) => b.mpg - a.mpg || a.id - b.id).slice(0, topN);
      return { team, players, strength: players.reduce((s, p) => s + p.gameScore, 0) };
    })
    .sort((a, b) => b.strength - a.strength || a.team.localeCompare(b.team));
}
