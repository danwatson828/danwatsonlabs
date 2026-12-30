/** What a `/call` address opens: a shared situation, or a play from a past game. */
import { BROKEN, readLink, type Opened } from "./link";
import { gameFile } from "./game-files";
import { playsOf, toSituation } from "./games";
import { league } from "./league";

const CLOSED = "This tool can't open that play. It doesn't cover overtime or past kickoffs.";

export type Search = Promise<Record<string, string | string[] | undefined>>;

export async function opened(search: Search): Promise<Opened> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await search))
    if (value !== undefined) query.set(key, Array.isArray(value) ? value[0]! : value);

  // A past play: ?play=2014_20_GB_SEA.151
  const asked = query.get("play");
  if (asked === null) return readLink(query);
  const [id = "", index = ""] = asked.split(".");
  const game = gameFile(id);
  const play = game && /^\d+$/.test(index) ? playsOf(game)[Number(index)] : undefined;
  if (!game || !play) return BROKEN;
  // A past kickoff has no spot, and overtime isn't in the tool.
  const situation = play.down > 0 ? toSituation(game, play, league) : null;
  return situation ? { situation, note: null, broken: false } : { ...BROKEN, note: CLOSED };
}
