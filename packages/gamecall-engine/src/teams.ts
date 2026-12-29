/** Real teams, from data/nfl/gamecall/teams.json (written by pipelines/nfl/teams.py). */
import type { Roof } from "./fourth";

export interface Team {
  code: string;
  name: string;
  color: string;
  trim: string;
  /** Points better than an average team, read out of this season's point spreads. */
  strength: number;
  /** Points its games are expected to have above or below an average one. */
  scoring: number;
  roof: string;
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
  home_edge: number;
  total: number;
  teams: Team[];
}

export function team(league: League, code: string): Team {
  const found = league.teams.find((t) => t.code === code);
  if (!found) throw new Error(`no team ${code}`);
  return found;
}

const half = (x: number) => Math.round(x * 2) / 2 || 0;

/** The line these two would likely get. `spread` is how many points the home team is favored by. */
export function pregame(league: League, home: string, away: string, neutral: boolean) {
  const [h, a] = [team(league, home), team(league, away)];
  return {
    spread: half(h.strength - a.strength + (neutral ? 0 : league.home_edge)),
    total: half(league.total + h.scoring + a.scoring),
  };
}

export const homeRoof = (t: Team): Roof =>
  t.roof === "outdoors" || t.roof === "open" ? t.roof : "dome";
