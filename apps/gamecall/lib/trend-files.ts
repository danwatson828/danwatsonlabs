import { readFileSync } from "node:fs";
import { join } from "node:path";
import { teamSummary, type Trends } from "./trends";

/** Read while the site is built, and by the preview cards. */
export const trends = () =>
  JSON.parse(
    readFileSync(join(process.cwd(), "../../data/nfl/gamecall/trends.json"), "utf8"),
  ) as Trends;

export function team(code: string) {
  const all = trends();
  const found = all.teams.find((t) => t.team === code);
  return found
    ? { ...found, summary: teamSummary(found, all.teams.length, all.ranks, all.through) }
    : null;
}
