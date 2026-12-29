import type { League, Team } from "@dwl/gamecall-engine";
import teams from "../../../data/nfl/gamecall/teams.json";

export const league: League = teams;

/** A team's colors, for `team-block` and the field. */
export const colors = (t: Team) => ({ "--team": t.color, "--trim": t.trim }) as React.CSSProperties;
