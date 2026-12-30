/** Team seasons and league trends, as written by pipelines/nfl/trends.py. Nothing is computed here. */
import { between, ordinal, share, signed, standing } from "./coach-text";
import type { Grade, Repeat } from "./coaches";

/** A grade without the parts only the coach files have. */
export type TeamRecord = Omit<
  Grade,
  "fourth" | "tries" | "total" | "ruled_out" | "swing" | "swing_close" | "gave_up"
>;
export interface TeamSeason extends TeamRecord {
  season: number;
  /** Most calls first. */
  coaches: { id: string; coach: string; n: number }[];
}
/** One coach's run of seasons with a team, per 160 decisions. No ranks. */
export interface Stretch extends Omit<TeamRecord, "rank" | "rank_low" | "rank_high"> {
  id: string;
  coach: string;
  years: [number, number];
}
export interface TeamFile {
  /** Today's code, in every season. */
  team: string;
  all: TeamRecord;
  seasons: TeamSeason[];
  /** Newest first. */
  coaches: Stretch[];
}
/** A value with its 90% range, from resampling games. */
export type Ranged = [value: number, low: number, high: number];
export interface LeagueSeason {
  season: number;
  n: number;
  fourths: number;
  went: number;
  clear: number;
  clear_right: number;
  clear_go: number;
  clear_go_right: number;
  /** Percent that went when the model clearly said go. */
  go: Ranged;
  /** Percent of clear calls that matched the model. */
  right: Ranged;
  /** Points of win probability given up, per team per game. */
  gave_up: Ranged;
  gave_up_clear: Ranged;
}
export interface Trends {
  through: number;
  /** Whether team scores repeat from season to season, so ranks can be shown. */
  ranks: boolean;
  repeats: Record<"decisions" | "same_coach" | "new_coach" | "luck", Repeat>;
  teams: TeamFile[];
  league: LeagueSeason[];
  distance: {
    distance: string;
    spans: { years: [number, number]; n: number; went: Ranged }[];
  }[];
}

/** "5th to 12th", or one place when the range is that narrow. */
export const places = (g: Pick<TeamRecord, "rank_low" | "rank_high">) =>
  g.rank_low === g.rank_high
    ? ordinal(g.rank_low!)
    : `${ordinal(g.rank_low!)} to ${ordinal(g.rank_high!)}`;

/** One sentence on all of a team's calls. */
export function teamSummary(t: TeamFile, of: number, ranks: boolean, through: number): string {
  const range = `${signed(t.all.score)} points a season (90% range ${between(t.all.low, t.all.high)})`;
  const said = {
    above: `The model estimates ${t.team} beat the league's usual choices by ${range.replace("+", "")}.`,
    below: `The model estimates ${t.team} fell short of the league's usual choices: ${range}.`,
    average: `${t.team}'s calls can't be told apart from the league's usual choices: ${range}.`,
  }[standing(t.all)];
  const place = ranks ? ` Anywhere from ${places(t.all)} of ${of} teams is plausible.` : "";
  return `${said}${place} That covers ${t.seasons[0]!.season} to ${through}.`;
}

/** The league page's answer in one sentence. */
export function leagueSummary({ league }: Pick<Trends, "league">): string {
  const [first, last] = [league[0]!, league.at(-1)!];
  return `When the model clearly said go, teams went ${share(first.clear_go_right, first.clear_go)} of the time in ${first.season} and ${share(last.clear_go_right, last.clear_go)} in ${last.season}.`;
}
