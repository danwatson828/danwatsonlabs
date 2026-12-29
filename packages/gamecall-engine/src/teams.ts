/** Real teams by season, from data/nfl/gamecall/teams.json (written by pipelines/nfl/teams.py). */
import type { Roof } from "./fourth";

/** A team as it was in one season. Codes are the ones used then: OAK in 2007, LV now. */
export interface TeamSeason {
  code: string;
  year: number;
}

export interface Team {
  code: string;
  name: string;
  /** Today's code for the same franchise. */
  club: string;
  /** Points better than an average team that season, read out of its point spreads. */
  strength: number;
  /** Points its games were expected to have above or below an average one. */
  scoring: number;
  stadium: string;
  /** The roofs its stadium can have, the usual one first. */
  roofs: Roof[];
  /** Wins, losses, ties. */
  record: number[];
  scored: number;
  allowed: number;
  /** Fourth downs converted, tried. */
  fourth: number[];
  /** Field goals made, tried. */
  kicks: number[];
}

export interface League {
  season: number;
  through_week: number;
  colors: Record<string, { color: string; trim: string }>;
  seasons: Record<string, { home_edge: number; total: number; teams: Team[] }>;
}

export function season(league: League, year: number) {
  const found = league.seasons[year];
  if (!found) throw new Error(`no season ${year}`);
  return found;
}

export function team(league: League, { code, year }: TeamSeason): Team {
  const found = season(league, year).teams.find((t) => t.code === code);
  if (!found) throw new Error(`no ${code} in ${year}`);
  return found;
}

/** The seasons a franchise has played, newest first. */
export const yearsOf = (league: League, club: string): number[] =>
  Object.keys(league.seasons)
    .map(Number)
    .filter((year) => season(league, year).teams.some((t) => t.club === club))
    .sort((a, b) => b - a);

/** The name a franchise went by in a season, from today's code: LV in 2007 is OAK. */
export function asThen(league: League, club: string, year: number): TeamSeason | null {
  const then = season(league, year).teams.find((t) => t.club === club);
  return then ? { code: then.code, year } : null;
}

/** The same franchise in another season, under the code it had then. */
export function inYear(league: League, from: TeamSeason, year: number): TeamSeason {
  const { club } = team(league, from);
  const then = season(league, year).teams.find((t) => t.club === club);
  return then ? { code: then.code, year } : from;
}

const half = (x: number) => Math.round(x * 2) / 2 || 0;

/**
 * The line these two would likely get. `spread` is how many points the home team is favored by.
 * Each team is measured against its own season, so two eras meet as if they were equally good.
 */
export function pregame(league: League, home: TeamSeason, away: TeamSeason, neutral: boolean) {
  const [h, a] = [team(league, home), team(league, away)];
  const [then, there] = [season(league, home.year), season(league, away.year)];
  return {
    spread: half(h.strength - a.strength + (neutral ? 0 : then.home_edge)),
    total: half((then.total + there.total) / 2 + h.scoring + a.scoring),
  };
}
