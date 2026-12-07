import "server-only";
import {
  ageOn,
  agingFor,
  backtest,
  gameScore,
  leagueRates,
  perGameOf,
  project,
} from "@dwl/player-model";
import { extraScatter, fitLine, type SimModel, type SimTeam } from "@dwl/player-model/sim";
import data from "../../../data/nba/team_seasons.json";
import { booksOf, TEAMS } from "@/lib/league";
import { BACKTEST, HISTORY, LAST_STATS_SEASON } from "@/lib/players";
import type { TeamSeason } from "@/lib/teams";
import { ROTATION } from "@/lib/team-view";

/**
 * The model lab: every check on the projections and the season simulation, rerun at build
 * time from the same data the pages use (docs/evals/season-sim-v0.md). Nothing here is tuned
 * by hand; each number comes from a fit or a backtest below.
 */

const LAST = LAST_STATS_SEASON;
const TEAM_SEASONS = data.teams as TeamSeason[];
/** The team a player logged the most minutes for in the last finished season. */
const seasonTeam = (p: (typeof HISTORY)[number]) =>
  (p.seasons.find((s) => s.season === LAST) as { team?: string } | undefined)?.team;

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
  const raw = project(p, LAST, leagueLast);
  if (!raw || raw.lastGameScore === undefined) return [];
  const proj = adjustLast(p, raw);
  const a = gameScore(perGameOf(actual));
  return [
    {
      name: p.name,
      team: seasonTeam(p) ?? p.team,
      age: p.birthDate ? ageOn(p.birthDate, LAST) : undefined,
      projected: proj.gameScore,
      actual: a,
      naive: raw.lastGameScore,
      error: a - proj.gameScore,
    },
  ];
});

const mae = (xs: number[]) => xs.reduce((s, x) => s + Math.abs(x), 0) / Math.max(1, xs.length);

// 2. Calibration: the 80% range is set from one season's misses. Does it hold on the next?
const prior = backtest(HISTORY, LAST - 1, 500, agingFor(HISTORY, LAST - 1).adjust);
export const CALIBRATION = {
  fromSeason: LAST - 1,
  onSeason: LAST,
  low: prior.p10,
  high: prior.p90,
  /** Share of last season's misses inside the range set the season before. Target 0.80. */
  coverage:
    MISSES.filter((m) => m.error >= prior.p10 && m.error <= prior.p90).length / MISSES.length,
  belowShare: MISSES.filter((m) => m.error < prior.p10).length / MISSES.length,
  aboveShare: MISSES.filter((m) => m.error > prior.p90).length / MISSES.length,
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
    bias: ms.reduce((s, m) => s + m.error, 0) / Math.max(1, ms.length),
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

// 4. Team model. Rotation strength is the summed projection of each team's top players,
//    made before the season from earlier seasons only; net rating is what happened.
const allProjLast = HISTORY.flatMap((p) => {
  const team = seasonTeam(p);
  const raw = team ? project(p, LAST, leagueLast) : undefined;
  return raw && team ? [{ team, gs: adjustLast(p, raw).gameScore }] : [];
});
const retroStrength = new Map<string, number>();
for (const code of new Set(allProjLast.map((p) => p.team).filter(Boolean)))
  retroStrength.set(
    code,
    allProjLast
      .filter((p) => p.team === code)
      .map((p) => p.gs)
      .sort((a, b) => b - a)
      .slice(0, ROTATION)
      .reduce((a, b) => a + b, 0),
  );
const lastTeams = TEAM_SEASONS.filter(
  (t) => t.season === LAST && retroStrength.has(t.abbreviation),
);
export const NET_FIT = fitLine(
  lastTeams.map((t) => retroStrength.get(t.abbreviation)!),
  lastTeams.map((t) => t.netRating),
);
export const NET_POINTS = lastTeams.map((t) => ({
  code: t.abbreviation,
  strength: retroStrength.get(t.abbreviation)!,
  net: t.netRating,
  wins: t.wins,
}));

/** Wins from net rating, on every team-season in the data, scaled to 82 games. */
export const WIN_FIT = fitLine(
  TEAM_SEASONS.map((t) => t.netRating),
  TEAM_SEASONS.map((t) => (t.wins / t.gp) * 82),
);
export const WIN_POINTS = TEAM_SEASONS.length;

/** Retro check: preseason-style win forecasts for the last season against what happened. */
export const RETRO = (() => {
  const rows = NET_POINTS.map((p) => ({
    ...p,
    predicted: WIN_FIT.a + WIN_FIT.b * (NET_FIT.a + NET_FIT.b * p.strength),
  }));
  return {
    rows,
    mae: mae(rows.map((r) => r.wins - r.predicted)),
    naiveMae: mae(rows.map((r) => r.wins - 41)),
  };
})();

const ERRORS = BACKTEST.errors.map((e) => Math.round(e * 100) / 100);
/** Team scatter the player misses don't already explain; see extraScatter in sim.ts. */
export const TEAM_SCATTER = extraScatter(NET_FIT, ERRORS, ROTATION);

export const SIM_MODEL: SimModel = {
  errors: ERRORS,
  toNet: { a: NET_FIT.a, b: NET_FIT.b, residSd: TEAM_SCATTER },
  toWins: { a: WIN_FIT.a, b: WIN_FIT.b },
};

/** This season's league as the simulator sees it: each team's top projected players. */
export const SIM_TEAMS: SimTeam[] = TEAMS.map((t) => ({
  code: t.code,
  conference: t.conference,
  rotation: booksOf(t.code)
    .filter((c) => !c.dead && c.gs !== undefined)
    .map((c) => c.gs!)
    .sort((a, b) => b - a)
    .slice(0, ROTATION),
}));
