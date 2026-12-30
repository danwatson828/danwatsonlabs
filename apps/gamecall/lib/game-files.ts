import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { GameFile } from "./games";

/** One past game, read on the server from its season's file (docs/adr/019). */
export function gameFile(id: string): GameFile | null {
  const season = /^(\d{4})_\d\d_[A-Z]+_[A-Z]+$/.exec(id)?.[1];
  if (!season) return null;
  try {
    const path = join(process.cwd(), "../../data/nfl/gamecall/games", `${season}.json.gz`);
    const { games } = JSON.parse(gunzipSync(readFileSync(path)).toString()) as {
      games: GameFile[];
    };
    return games.find((g) => g.id === id) ?? null;
  } catch {
    return null; // no such season
  }
}
