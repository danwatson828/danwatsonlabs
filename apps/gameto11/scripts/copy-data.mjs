/**
 * Copies the player export (data/gameto11, written by pipelines/nba/gameto11_export.py) into
 * public/data, so the app serves one small JSON file per player and fetches it on demand.
 * teams.csv becomes teams.json. public/data is git-ignored: data/gameto11 is the one source.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const from = new URL("../../../data/gameto11/", import.meta.url);
const to = new URL("../public/data/", import.meta.url);

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(new URL("players/", from), new URL("players/", to), { recursive: true });
cpSync(new URL("index.json", from), new URL("index.json", to));

const [header, ...rows] = readFileSync(new URL("teams.csv", from), "utf8").trim().split("\n");
const cols = header.split(",");
const teams = rows.map((line) => {
  const v = Object.fromEntries(line.split(",").map((x, i) => [cols[i], x]));
  return {
    franchise: v.franchise,
    from: Number(v.from_season),
    to: v.to_season ? Number(v.to_season) : null,
    city: v.city,
    name: v.name,
  };
});
writeFileSync(new URL("teams.json", to), JSON.stringify(teams));
console.log(`copied ${rows.length} team rows and the player export to public/data`);
