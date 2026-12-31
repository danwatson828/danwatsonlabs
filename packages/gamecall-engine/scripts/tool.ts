/**
 * What the app's main tool would say about past fourth downs and tries, for pipelines/nfl/games.
 *
 *     node scripts/tool.ts <rows.json> <out.bin>
 *
 * The tool plays every situation under this season's rules with the shipped fit, and takes the total
 * from the two teams' seasons. Out go its values for up to three options, in the usual order.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import type { Fourth, Roof } from "../src/fourth";
import type { League } from "../src/teams";

registerHooks({
  resolve: (name, context, next) =>
    next(/^\.\.?\/.*\/?[a-z-]+$/.test(name) ? `${name}.ts` : name, context),
});
const { readEndings } = await import("../src/ending");
const { gunzip, readFits } = await import("../src/fit");
const { engine } = await import("../src/fourth");
const { asThen, pregame } = await import("../src/teams");

const DATA = new URL("../../../data/nfl/gamecall/", import.meta.url);
const file = (name: string) => readFileSync(new URL(name, DATA));
const [rowsPath, out] = process.argv.slice(2) as [string, string];
const open = (name: string) => gunzip(new Uint8Array(file(name)).buffer);
const [usual] = readFits(await open("model.bin.gz"));
const [ending] = readEndings(await open("endgame.bin.gz"));
const league = JSON.parse(file("teams.json").toString()) as League;
const rows = JSON.parse(readFileSync(rowsPath, "utf8")) as Record<string, number[]> & {
  roof: Roof[];
  home_team: string[];
  away_team: string[];
};
const answer = engine({ ...usual!, ending: ending! });
const result = new Float64Array(3 * rows.season!.length).fill(NaN);
rows.season!.forEach((year, i) => {
  const at = (name: string) => rows[name]![i] as number;
  const home = asThen(league, rows.home_team[i]!, year);
  const away = asThen(league, rows.away_team[i]!, year);
  if (!home || !away) return;
  const { total } = pregame(league, home, away, at("neutral") === 1);
  const quarter = at("quarter") as Fourth["quarter"];
  const { values } = answer({
    moment: at("is_try") ? "try" : 4,
    quarter,
    secondsLeft: at("seconds_left"),
    scoreDiff: at("score_diff"),
    favoredBy: at("favored_by"),
    total,
    yardsToGoal: at("yards_to_goal"),
    yardsToGo: at("yards_to_go"),
    roof: rows.roof[i]!,
    home: at("home"),
    timeouts: at("timeouts"),
    opponentTimeouts: at("opponent_timeouts"),
    receivesSecondHalf: quarter <= 2 ? at("receives_second_half") === 1 : null,
  });
  const some = at("is_try")
    ? [values.kick_one, values.go_two]
    : [values.go, values.field_goal, values.punt];
  some.forEach((v, j) => (result[3 * i + j] = v ?? NaN));
});
writeFileSync(out, new Uint8Array(result.buffer));
