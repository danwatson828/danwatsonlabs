import { team, type League, type TeamSeason } from "@dwl/gamecall-engine";
import teams from "../../../data/nfl/gamecall/teams.json";

export const league = teams as unknown as League;

/** A team's color, for `team-block`. */
export function colors(pick: TeamSeason) {
  return { "--team": league.colors[team(league, pick).club]!.color } as React.CSSProperties;
}
