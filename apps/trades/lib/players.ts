import "server-only";
import {
  backtest,
  gameScore,
  leagueRates,
  perGameOf,
  project,
  type PlayerHistory,
} from "@dwl/player-model";
import data from "../../../data/nba/player_seasons.json";

/** Real data: BallDontLie API box scores via Dan Watson's NBA Analytics database. */
export const STATS_SOURCE = {
  name: data.source,
  url: data.sourceUrl,
  asOf: data.asOf,
  seasons: data.seasons,
};

const players = data.players as PlayerHistory[];
const lastSeason = Math.max(...players.flatMap((p) => p.seasons.map((s) => s.season)));
export const TARGET_SEASON = lastSeason + 1;
export const seasonLabel = (y: number) => `${y}-${String(y + 1).slice(2)}`;

/** How the model did projecting the last finished season (two prior seasons of history). */
export const BACKTEST = backtest(players, lastSeason);

export interface PlayerRow {
  id: number;
  name: string;
  position: string;
  team: string;
  /** Projected Game Score per game, with an 80% range from the backtest. */
  gameScore: number;
  low: number;
  high: number;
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

/** Every player's projection for the target season. */
export const PROJECTIONS = players.flatMap((p) => project(p, TARGET_SEASON, league) ?? []);

export const PLAYER_ROWS: PlayerRow[] = players
  .flatMap((p) => {
    const proj = project(p, TARGET_SEASON, league);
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
