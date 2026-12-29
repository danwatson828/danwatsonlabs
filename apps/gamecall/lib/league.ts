import { team, type League, type TeamSeason } from "@dwl/gamecall-engine";
import teams from "../../../data/nfl/gamecall/teams.json";

export const league = teams as unknown as League;

/** A team's colors, for `team-block` and the field. */
export function colors(pick: TeamSeason) {
  const { color, trim } = league.colors[team(league, pick).club]!;
  return { "--team": color, "--trim": trim } as React.CSSProperties;
}
