import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { takeaway } from "./coach-text";
import type { Board, Coach } from "./coaches";

/** Read while the site is built, and by the preview cards. The pages themselves are static. */
const FROM = join(process.cwd(), "../../data/nfl/gamecall/coaches");
const read = <T>(file: string) => JSON.parse(readFileSync(join(FROM, file), "utf8")) as T;

export const board = () => read<Board>("all.json");
export const coachIds = () =>
  readdirSync(join(FROM, "coach")).map((file) => file.replace(".json", ""));
export const coach = (id: string) => read<Coach>(`coach/${id}.json`);

/** The coach page's one-line answer. */
export function summary(c: Coach): string {
  const all = board();
  const judged = all.careers.filter((x) => x.n >= all.ranked_from);
  return takeaway(c.coach, c.all.career, {
    on: all.ranks,
    from: all.ranked_from,
    of: judged.length,
  });
}
