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
  project,
  type PlayerHistory,
} from "@dwl/player-model";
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
        low: proj.gameScore + BACKTEST.p10,
        high: proj.gameScore + BACKTEST.p90,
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
