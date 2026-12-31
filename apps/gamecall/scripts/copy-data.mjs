/**
 * Copies the packed models, the coach grades, the best and worst calls, the past games and the
 * plays behind similar situations (data/nfl/gamecall, written by pipelines/nfl) into public/data,
 * which is git-ignored: data/nfl/gamecall is the one source.
 * A season of games is split into a list and one small file a game (docs/adr/019). The open
 * decisions dataset is written from the same games (lib/dataset.ts).
 */
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { DATASET, HEADER, rows } from "../lib/dataset.ts";

const from = new URL("../../../data/nfl/gamecall/", import.meta.url);
const to = new URL("../public/data/", import.meta.url);

mkdirSync(to, { recursive: true });
for (const file of ["model.bin.gz", "draws.bin.gz", "endgame.bin.gz"])
  cpSync(new URL(file, from), new URL(file, to));
for (const folder of ["coaches/", "calls/"])
  cpSync(new URL(folder, from), new URL(folder, to), { recursive: true });
mkdirSync(new URL("similar/", to), { recursive: true });
for (const file of ["recent.bin.gz", "older.bin.gz", "tries.bin.gz"])
  cpSync(new URL(`similar/${file}`, from), new URL(`similar/${file}`, to));

const games = new URL("games/", to);
rmSync(games, { recursive: true, force: true });
mkdirSync(games);
const decisions = [HEADER];
for (const file of readdirSync(new URL("games/", from)).sort()) {
  const season = JSON.parse(gunzipSync(readFileSync(new URL(`games/${file}`, from))));
  for (const game of season.games) decisions.push(...rows(game));
  const list = season.games.map(({ plays, decisions, weak, roof, ...game }) => {
    writeFileSync(
      new URL(`${game.id}.json`, games),
      JSON.stringify({ ...game, roof, weak, plays, decisions }),
    );
    return game;
  });
  writeFileSync(new URL(`${season.season}.json`, games), JSON.stringify(list));
}
writeFileSync(new URL(DATASET, to), `${decisions.join("\n")}\n`);
