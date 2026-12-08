import "server-only";
import { ageOn, agingFor, gameScore, leagueRates, perGameOf, quantile } from "@dwl/player-model";
import {
  extraScatter,
  fitLine,
  minutesCapped,
  type SimModel,
  type SimTeam,
} from "@dwl/player-model/sim";
import data from "../../../data/nba/team_seasons.json";
import { booksOf, strengthOf, TEAMS } from "@/lib/league";
import {
  DRAFT_SLOT,
  FIRST_BACKTEST,
  HISTORY,
  LAST_STATS_SEASON,
  projectionFor,
  RANGE,
  ROLLING,
  rookieGameScore,
} from "@/lib/players";
import type { TeamSeason } from "@/lib/teams";
import { ROTATION } from "@/lib/team-view";

/**
 * The model lab: every check on the projections and the season simulation, rerun at build
 * time from the same data the pages use (docs/evals/season-sim-v0.md). Nothing is tuned by
 * hand; each number comes from a fit or a backtest below, and every forecast is scored on
 * seasons its fit never saw.
 */

const LAST = LAST_STATS_SEASON;
const TEAM_SEASONS = data.teams as TeamSeason[];
/** The team a player logged the most minutes for in a season. */
const seasonTeam = (p: (typeof HISTORY)[number], season: number) =>
  (p.seasons.find((s) => s.season === season) as { team?: string } | undefined)?.team;
const mae = (xs: number[]) => xs.reduce((s, x) => s + Math.abs(x), 0) / Math.max(1, xs.length);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const seasonsFrom = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

// 1. Player misses in the last finished season, projected only from the seasons before it.
const adjustLast = agingFor(HISTORY, LAST).adjust;
const leagueLast = leagueRates(HISTORY, [LAST - 1, LAST - 2, LAST - 3]);
export interface Miss {
  name: string;
  team: string;
  age?: number;
  projected: number;
  actual: number;
  /** Last season's Game Score: the naive baseline. */
  naive: number;
  error: number;
}
export const MISSES: Miss[] = HISTORY.flatMap((p) => {
  const actual = p.seasons.find((s) => s.season === LAST);
  if (!actual || actual.min < 500) return [];
  const proj = projectionFor(p, LAST, leagueLast, adjustLast);
  if (!proj || proj.lastGameScore === undefined) return [];
  const a = gameScore(perGameOf(actual));
  return [
    {
      name: p.name,
      team: seasonTeam(p, LAST) ?? p.team,
      age: p.birthDate ? ageOn(p.birthDate, LAST) : undefined,
      projected: proj.gameScore,
      actual: a,
      naive: proj.lastGameScore,
      error: a - proj.gameScore,
    },
  ];
});

// 2. Calibration, rolling origin: each season's misses against the range set before it.
const lastRoll = ROLLING.at(-1)!;
export const CALIBRATION = {
  rows: ROLLING,
  /** Average share inside the 80% range over every season tested. Target 0.80. */
  mean: mean(ROLLING.map((r) => r.coverage)),
  onSeason: lastRoll.season,
  low: lastRoll.low,
  high: lastRoll.high,
  coverage: lastRoll.coverage,
  belowShare: lastRoll.below,
  aboveShare: lastRoll.above,
};

// 3. Where the projection misses most.
const AGE_BUCKETS = [
  { label: "23 and under", lo: 0, hi: 23 },
  { label: "24–27", lo: 24, hi: 27 },
  { label: "28–31", lo: 28, hi: 31 },
  { label: "32 and over", lo: 32, hi: 99 },
];
export const BY_AGE = AGE_BUCKETS.map((b) => {
  const ms = MISSES.filter((m) => m.age !== undefined && m.age >= b.lo && m.age <= b.hi);
  return {
    label: b.label,
    n: ms.length,
    model: mae(ms.map((m) => m.error)),
    naive: mae(ms.map((m) => m.actual - m.naive)),
    bias: mean(ms.map((m) => m.error)),
  };
});

/** Misses in 1-point bins, for the histogram. */
export const MISS_BINS = (() => {
  const bins = new Map<number, number>();
  for (const m of MISSES) {
    const b = Math.max(-8, Math.min(8, Math.round(m.error)));
    bins.set(b, (bins.get(b) ?? 0) + 1);
  }
  return Array.from({ length: 17 }, (_, i) => ({ at: i - 8, n: bins.get(i - 8) ?? 0 }));
})();

// 4. Team model. For every season with three seasons of history: each team's players, projected
//    before the season from earlier seasons only, against what the team did.
interface TeamPoint {
  season: number;
  code: string;
  net: number;
  wins: number;
  /** Top-8 sum minus that season's league average: net rating is relative, so strength is too. */
  strength: number;
  raw: number;
  /** Share of the top-8 sum in the top 3: how top-heavy the rotation is (not centered). */
  star: number;
  /** Alternatives to the top-8 sum, kept for the comparison table. */
  top5: number;
  top10: number;
  capped: number;
}
/**
 * Strength is measured against that season's league average. Game Score levels drift with the
 * era (scoring rose a lot over these seasons) while net rating always averages zero, so raw sums
 * pooled across seasons blur the fit.
 */
const centered = <T extends Record<K, number>, K extends string>(rows: T[], keys: K[]): T[] => {
  const means = Object.fromEntries(keys.map((k) => [k, mean(rows.map((r) => r[k]))]));
  return rows.map((r) => ({
    ...r,
    ...Object.fromEntries(keys.map((k) => [k, r[k] - means[k]!])),
  }));
};
/**
 * Each season's rosters as the prior sees them: every player with a projection made before the
 * season, on the team he played the most minutes for, keyed by player id. A rookie has nothing
 * to project from: he counts for his slot's rookie average, as he does in the forecast. His
 * minutes aren't known, so the minutes-capped sum leaves him out.
 */
function rostersFor(season: number) {
  const league = leagueRates(HISTORY, [season - 1, season - 2, season - 3]);
  const byTeam = new Map<string, { key: string; gs: number; mpg: number }[]>();
  for (const p of HISTORY) {
    const team = seasonTeam(p, season);
    if (!team) continue;
    const proj = projectionFor(p, season, league);
    const slot = proj ? undefined : DRAFT_SLOT.get(p.id);
    const gs =
      proj?.gameScore ?? (slot?.year === season ? rookieGameScore(slot.pick, season) : undefined);
    if (gs !== undefined)
      byTeam.set(team, [
        ...(byTeam.get(team) ?? []),
        { key: String(p.id), gs, mpg: proj?.mpg ?? 0 },
      ]);
  }
  return byTeam;
}
export const SEASON_ROSTERS = new Map(
  seasonsFrom(FIRST_BACKTEST, LAST).map((season) => [season, rostersFor(season)] as const),
);

export const TEAM_POINTS: TeamPoint[] = seasonsFrom(FIRST_BACKTEST, LAST).flatMap((season) => {
  const byTeam = SEASON_ROSTERS.get(season)!;
  const rows = TEAM_SEASONS.filter((t) => t.season === season && byTeam.has(t.abbreviation)).map(
    (t) => {
      const gs = byTeam
        .get(t.abbreviation)!
        .map((p) => p.gs)
        .sort((a, b) => b - a);
      const top = (n: number) => gs.slice(0, n).reduce((a, b) => a + b, 0);
      return {
        season,
        code: t.abbreviation,
        net: t.netRating,
        wins: (t.wins / t.gp) * 82,
        strength: top(ROTATION),
        raw: top(ROTATION),
        star: top(3) / top(ROTATION),
        top5: top(5),
        top10: top(10),
        capped: minutesCapped(byTeam.get(t.abbreviation)!),
      };
    },
  );
  return centered(rows, ["strength", "top5", "top10", "capped"]);
});

export const NET_FIT = fitLine(
  TEAM_POINTS.map((p) => p.strength),
  TEAM_POINTS.map((p) => p.net),
);
export const NET_POINTS = TEAM_POINTS;

/** Ways to add up a roster, each fitted to net rating on the same team-seasons. */
export const STRENGTH_TRIALS = (
  [
    ["Top 8 projections, summed (in use)", "strength"],
    ["Top 8, not measured against the league that season", "raw"],
    ["Top 5, summed", "top5"],
    ["Top 10, summed", "top10"],
    ["Everyone, capped at 240 minutes a game", "capped"],
  ] as const
).map(([label, key]) => {
  const f = fitLine(
    TEAM_POINTS.map((p) => p[key]),
    TEAM_POINTS.map((p) => p.net),
  );
  return { label, r2: f.r2, residSd: f.residSd, inUse: key === "strength" };
});

/** Wins from net rating, on every team-season in the data, scaled to 82 games. */
export const WIN_FIT = fitLine(
  TEAM_SEASONS.map((t) => t.netRating),
  TEAM_SEASONS.map((t) => (t.wins / t.gp) * 82),
);
export const WIN_POINTS = TEAM_SEASONS.length;

/**
 * Retro check, out of sample: forecast each season's wins with both lines fitted only on the
 * seasons before it. Starts two seasons in, so the first fit has 60 teams.
 */
function retroFor(season: number) {
  const before = TEAM_POINTS.filter((p) => p.season < season);
  const net = fitLine(
    before.map((p) => p.strength),
    before.map((p) => p.net),
  );
  const earlier = TEAM_SEASONS.filter((t) => t.season < season);
  const wins = fitLine(
    earlier.map((t) => t.netRating),
    earlier.map((t) => (t.wins / t.gp) * 82),
  );
  const rows = TEAM_POINTS.filter((p) => p.season === season).map((p) => ({
    ...p,
    predicted: wins.a + wins.b * (net.a + net.b * p.strength),
  }));
  return {
    season,
    rows,
    mae: mae(rows.map((r) => r.wins - r.predicted)),
    naiveMae: mae(rows.map((r) => r.wins - 41)),
  };
}
export const RETRO = retroFor(LAST);
export const RETRO_BY_SEASON = seasonsFrom(FIRST_BACKTEST + 2, LAST).map(retroFor);

/**
 * The simulator's miss draws: 201 evenly spaced quantiles of every pooled miss, so the page
 * carries the shape of thousands of misses in a few hundred numbers. Centered on zero: the
 * misses average above zero only because players who slump lose minutes and drop out of the
 * backtest, and a shift every team shares wouldn't change anyone's net rating anyway.
 */
const MISS_MEAN = mean(RANGE.errors);
const ERRORS = Array.from(
  { length: 201 },
  (_, i) => Math.round((quantile(RANGE.errors, i / 200) - MISS_MEAN) * 100) / 100,
);
/** Team scatter the player misses don't already explain; see extraScatter in sim.ts. */
export const TEAM_SCATTER = extraScatter(NET_FIT, ERRORS, ROTATION);

/** This season's league as the simulator sees it: each team's top projected players. */
export const SIM_TEAMS: SimTeam[] = TEAMS.map((t) => ({
  code: t.code,
  conference: t.conference,
  rotation: booksOf(t.code)
    .flatMap((c) => (c.dead ? [] : (strengthOf(c) ?? [])))
    .sort((a, b) => b - a)
    .slice(0, ROTATION),
}));

/** This season's league-average strength: the fit's zero point, folded into its intercept. */
const LEAGUE_STRENGTH = mean(SIM_TEAMS.map((t) => t.rotation.reduce((a, b) => a + b, 0)));

export const SIM_MODEL: SimModel = {
  errors: ERRORS,
  toNet: { a: NET_FIT.a - NET_FIT.b * LEAGUE_STRENGTH, b: NET_FIT.b, residSd: TEAM_SCATTER },
  toWins: { a: WIN_FIT.a, b: WIN_FIT.b },
};
