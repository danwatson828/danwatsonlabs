import "server-only";
import { nameKey } from "@dwl/player-model";
import {
  fitCarryover,
  rosterYears,
  teamExperience,
  yearsIn,
  type Carryover,
} from "@dwl/player-model/draft";
import historyData from "../../../data/nba/draft_history.json";
import playerData from "../../../data/nba/player_seasons.json";
import profileData from "../../../data/nba/player_profiles.json";
import teamSeasons from "../../../data/nba/team_seasons.json";

/**
 * How long each roster has been in the league, and how a record carries into later seasons
 * from margin and that experience (docs/evals/draft-value-v0.md). Joins the data; the fit and
 * the rules for counting years are in player-model.
 */

/**
 * First season fitted. Draft picks in the data start in 2003, so years in the league are exact
 * for most rotations only from about 2013 on; before that, a veteran drafted before 2003 would
 * count as 10.
 */
const HISTORY_FROM = 2013;
/** The season under way: 2026 is 2026-27. */
const NOW = 2026;

const drafted = new Map<number, number>();
for (const p of historyData.picks as { id: number | null; year: number }[])
  if (p.id) drafted.set(p.id, p.year);

// Records in later seasons: 2013-14 to 2025-26, margin and minutes-weighted years in the league.
const PAST = teamExperience(
  playerData.players as Parameters<typeof teamExperience>[0],
  drafted,
  HISTORY_FROM,
);
const FACTS = (
  teamSeasons.teams as {
    season: number;
    abbreviation: string;
    gp: number;
    wins: number;
    margin: number;
  }[]
)
  .filter((r) => r.season >= HISTORY_FROM && r.gp > 0 && PAST.has(`${r.abbreviation}-${r.season}`))
  .map((r) => ({
    team: r.abbreviation,
    season: r.season,
    winPct: r.wins / r.gp,
    margin: r.margin,
    experience: PAST.get(`${r.abbreviation}-${r.season}`)!,
  }));
export const CARRYOVER: Carryover[] = fitCarryover(FACTS, 6);
export const CARRYOVER_FACTS = FACTS;

// This season: each player's years in the league and minutes so far, by team.
interface ProfileLite {
  id: number;
  name: string;
  bio: { draftYear: number | null };
  lines: { season: number; type: string; team: string | null; min: number }[];
}
const profiles = (profileData as unknown as { firstSeason: number; players: ProfileLite[] })
  .players;
const profilesFrom = (profileData as unknown as { firstSeason: number }).firstSeason;

export interface PlayerYears {
  team: string;
  /** Years in the league this season. */
  years: number;
  /** Regular-season minutes so far this season. */
  minutes: number;
}
const NOW_BY_NAME = new Map<string, PlayerYears>();
for (const p of profiles) {
  const line = p.lines.find((l) => l.season === NOW && l.type === "regular");
  const seen = p.lines.map((l) => l.season);
  const years = yearsIn(
    NOW,
    p.bio.draftYear ?? drafted.get(p.id),
    seen.length ? Math.min(...seen) : NOW,
    profilesFrom,
  );
  NOW_BY_NAME.set(nameKey(p.name), {
    team: line?.team ?? "",
    years,
    minutes: line?.min ?? 0,
  });
}
/** A player's years in the league and minutes so far this season, by name. */
export const yearsOf = (name: string) => NOW_BY_NAME.get(nameKey(name));

/** Each team's minutes-weighted years in the league so far this season, and the minutes. */
export const EXPERIENCE_NOW: Record<string, { years: number; minutes: number }> = {};
{
  const by = new Map<string, PlayerYears[]>();
  for (const p of NOW_BY_NAME.values()) {
    if (!p.team || !p.minutes) continue;
    by.set(p.team, [...(by.get(p.team) ?? []), p]);
  }
  for (const [team, ps] of by)
    EXPERIENCE_NOW[team] = {
      years: rosterYears(ps)!,
      minutes: ps.reduce((a, p) => a + p.minutes, 0),
    };
}
