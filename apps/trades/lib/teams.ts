import "server-only";
import { rosterStrength } from "@dwl/player-model";
import data from "../../../data/nba/team_seasons.json";
import { PROJECTIONS, TARGET_SEASON } from "./players";

export interface TeamSeason {
  season: number;
  id: number;
  abbreviation: string;
  name: string;
  gp: number;
  wins: number;
  losses: number;
  margin: number;
  pace: number;
  offRating: number;
  defRating: number;
  netRating: number;
}

const seasons = data.teams as TeamSeason[];
const last = Math.max(...seasons.map((t) => t.season));

export const TEAM_SOURCE = {
  name: data.source,
  seasons: data.seasons,
  possessions: data.possessions,
  mismatches: data.boxScoreMismatches as Record<string, number>,
};

const strength = rosterStrength(PROJECTIONS);
const strengthRank = new Map(strength.map((s, i) => [s.team, { ...s, rank: i + 1 }]));
const netRank = new Map(
  seasons
    .filter((t) => t.season === last)
    .sort((a, b) => b.netRating - a.netRating || a.id - b.id)
    .map((t, i) => [t.abbreviation, i + 1]),
);

export interface TeamRow {
  abbreviation: string;
  name: string;
  /** Oldest season first. */
  history: TeamSeason[];
  lastSeason: TeamSeason;
  netRank: number;
  strength: number;
  strengthRank: number;
  /** Top players by projected minutes, with projected Game Score. */
  core: { name: string; mpg: number; gameScore: number }[];
}

export const TEAM_ROWS: TeamRow[] = seasons
  .filter((t) => t.season === last)
  .map((t) => {
    const s = strengthRank.get(t.abbreviation);
    return {
      abbreviation: t.abbreviation,
      name: t.name,
      history: seasons.filter((h) => h.id === t.id).sort((a, b) => a.season - b.season),
      lastSeason: t,
      netRank: netRank.get(t.abbreviation)!,
      strength: s?.strength ?? 0,
      strengthRank: s?.rank ?? 30,
      core: (s?.players ?? []).map((p) => ({ name: p.name, mpg: p.mpg, gameScore: p.gameScore })),
    };
  })
  .sort((a, b) => a.strengthRank - b.strengthRank);

export const LAST_SEASON = last;
export { TARGET_SEASON };
