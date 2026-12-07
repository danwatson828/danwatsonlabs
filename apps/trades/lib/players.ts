import "server-only";
import {
  ageOn,
  nameKey,
  agingFor,
  backtest,
  gameScore,
  leagueRates,
  matchBirthDates,
  perGameOf,
  pooledBacktest,
  project,
  type PlayerHistory,
} from "@dwl/player-model";
import { pooledMisses } from "@dwl/player-model/stats";
import contracts from "../../../data/nba/contracts.json";
import data from "../../../data/nba/player_seasons.json";

/** Real data: BallDontLie API box scores via Dan Watson's NBA Analytics database. */
export const STATS_SOURCE = {
  name: data.source,
  url: data.sourceUrl,
  asOf: data.asOf,
  seasons: data.seasons,
};

/** Birth dates come from the contracts data, matched by name; unmatched players get no age adjustment. */
const players = matchBirthDates(
  data.players as PlayerHistory[],
  contracts.teams.flatMap((t) => t.players),
);
/** Every player's history with birth dates matched: the model lab reruns checks on it. */
export const HISTORY = players;
const lastSeason = Math.max(...players.flatMap((p) => p.seasons.map((s) => s.season)));
export const TARGET_SEASON = lastSeason + 1;
export const LAST_STATS_SEASON = lastSeason;
export const seasonLabel = (y: number) => `${y}-${String(y + 1).slice(2)}`;

/** How the model did projecting the last finished season (two prior seasons of history), with
 * the age curve fitted only on seasons before it. */
export const BACKTEST = backtest(players, lastSeason, 500, agingFor(players, lastSeason).adjust);
/** The same, without the age curve, to show what it adds. */
export const BACKTEST_NO_AGE = backtest(players, lastSeason);

/** First season with three seasons of history before it in the data. */
export const FIRST_BACKTEST =
  Math.min(...players.flatMap((p) => p.seasons.map((s) => s.season))) + 3;
const backtestSeasons = (to: number) =>
  Array.from({ length: to - FIRST_BACKTEST + 1 }, (_, i) => FIRST_BACKTEST + i);

/**
 * Ranges and simulation draws: every miss the plain model made, each season projected only from
 * the seasons before it, pooled over every season with three seasons of history. Thousands of
 * misses instead of one season's few hundred; the lab checks the 80% range holds out of sample.
 */
export const RANGE = pooledBacktest(players, backtestSeasons(lastSeason));
/** The same pooling for each box score stat, scaled by the projection (stats.ts). */
export const STAT_MISSES = pooledMisses(players, backtestSeasons(lastSeason));
/** Rolling-origin check: each season's misses against the range set from the seasons before. */
export const ROLLING = backtestSeasons(lastSeason)
  .slice(2)
  .map((season) => {
    const prior = pooledBacktest(players, backtestSeasons(season - 1));
    const test = backtest(players, season);
    const inside = test.errors.filter((e) => e >= prior.p10 && e <= prior.p90).length;
    return {
      season,
      n: test.n,
      mae: test.modelMae,
      naiveMae: test.baselineMae,
      low: prior.p10,
      high: prior.p90,
      coverage: inside / test.n,
      below: test.errors.filter((e) => e < prior.p10).length / test.n,
      above: test.errors.filter((e) => e > prior.p90).length / test.n,
      fromSeasons: prior.seasons,
    };
  });

const aging = agingFor(players, TARGET_SEASON);
export const AGE_CURVE = aging.curve;

export interface PlayerRow {
  id: number;
  name: string;
  position: string;
  team: string;
  /** Projected Game Score per game, with an 80% range from the backtest. */
  gameScore: number;
  low: number;
  high: number;
  /** Age on Feb 1 of the projected season, if his birth date matched. */
  age?: number;
  /** Game Score per game the age curve added (or took away). */
  ageAdjustment: number;
  /** Last season's Game Score per game, if he played. */
  last?: number;
  mpg: number;
  games: number;
  pts: number;
  reb: number;
  ast: number;
  rank: number;
}

const league = leagueRates(players, [lastSeason, lastSeason - 1, lastSeason - 2]);

const projectAged = (p: (typeof players)[number]) => {
  const proj = project(p, TARGET_SEASON, league);
  return proj && aging.adjust(p, proj);
};

/** A player's season lines, most recent first, and his age last season if known. */
export function historyOf(id: number) {
  const p = players.find((x) => x.id === id);
  if (!p) return undefined;
  return {
    seasons: [...p.seasons].filter((s) => s.gp > 0).sort((a, b) => b.season - a.season),
    ageLastSeason: p.birthDate ? ageOn(p.birthDate, lastSeason) : undefined,
    birthDate: p.birthDate,
  };
}

const byId = new Map(players.map((p) => [p.id, p]));
/** One player's projection for the target season, age-adjusted, with every box score stat. */
export const projectionOf = (id: number) => {
  const p = byId.get(id);
  return p && projectAged(p);
};

/** Every player's projection for the target season, age-adjusted. */
export const PROJECTIONS = players.flatMap((p) => projectAged(p) ?? []);

export const PLAYER_ROWS: PlayerRow[] = players
  .flatMap((p) => {
    const proj = projectAged(p);
    if (!proj) return [];
    const lastLine = p.seasons.find((s) => s.season === lastSeason);
    return [
      {
        id: p.id,
        name: p.name,
        position: p.position,
        team: p.team,
        gameScore: proj.gameScore,
        low: proj.gameScore + RANGE.p10,
        high: proj.gameScore + RANGE.p90,
        age: p.birthDate ? ageOn(p.birthDate, TARGET_SEASON) : undefined,
        ageAdjustment: proj.ageAdjustment,
        last: lastLine && lastLine.gp > 0 ? gameScore(perGameOf(lastLine)) : undefined,
        mpg: proj.mpg,
        games: proj.games,
        pts: proj.perGame.pts,
        reb: proj.perGame.reb,
        ast: proj.perGame.ast,
        rank: 0,
      },
    ];
  })
  .sort((a, b) => b.gameScore - a.gameScore || a.id - b.id)
  .map((r, i) => ({ ...r, rank: i + 1 }));

const idByName = new Map(PLAYER_ROWS.map((r) => [nameKey(r.name), r.id]));
/** The player page id for a name from the contracts data, if he has a projection. */
export const playerIdByName = (name: string) => idByName.get(nameKey(name));
