import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Board, Coach } from "./coaches";

/** Read while the site is built. Every page made from these files is static. */
const FROM = join(process.cwd(), "../../data/nfl/gamecall/coaches");
const read = <T>(file: string) => JSON.parse(readFileSync(join(FROM, file), "utf8")) as T;

export const board = () => read<Board>("all.json");
export const coachIds = () =>
  readdirSync(join(FROM, "coach")).map((file) => file.replace(".json", ""));
export const coach = (id: string) => read<Coach>(`coach/${id}.json`);
