/**
 * Values every snap and kickoff of past games with one fitted version, for pipelines/nfl/games.
 *
 *     node scripts/plays.ts <version.bin.gz> <rows.json> <out.bin> <late.json>
 *
 * Rows come in as columns. Out go three numbers a row: the chance of winning before the play, then
 * with a run and with a pass on first to third down. A blank is NaN. Regulation only.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import type { Early, Fit } from "../src/fit";
import type { Fourth, Roof } from "../src/fourth";
import type { Late } from "./late";

registerHooks({
  resolve: (name, context, next) =>
    next(/^\.\.?\/.*\/?[a-z-]+$/.test(name) ? `${name}.ts` : name, context),
});
const { gunzip, readFits } = await import("../src/fit");
const { engine } = await import("../src/fourth");
const { needsEnding } = await import("../src/ending");
const { winModel } = await import("../src/win");
const { endingsFor } = await import("./late");

type Season = Pick<Fit, "kickoffs" | "extra_point" | "field_goal" | "punt"> & {
  overtime: NonNullable<Fit["overtime_start"]>[];
  early: Early;
};
type Columns = Record<string, (number | null)[]> & { roof: Roof[] };

const [version, rowsPath, out, latePath] = process.argv.slice(2) as string[] as [
  string,
  string,
  string,
  string,
];
const endingOf = endingsFor(JSON.parse(readFileSync(latePath, "utf8")) as Late);
const [base] = readFits(await gunzip(new Uint8Array(readFileSync(version)).buffer)) as [
  Fit & { seasons: Record<string, Season> },
];
const rows = JSON.parse(readFileSync(rowsPath, "utf8")) as Columns;
const count = rows.season!.length;
const result = new Float64Array(3 * count).fill(NaN);
/** A team this short of time may kick early, so the kick counts too (src/early.ts). */
const LAST_KICK = 35;

// One season's rules at a time, since rows come season by season. `fold` is the group a game is in
// if the last two minutes could matter, and -1 if they can't.
let current = -1;
const ready = new Map<string, { fit: Fit; answer: ReturnType<typeof engine> }>();
function rules(season: number, playoff: number, fold: number) {
  if (season !== current) ready.clear();
  current = season;
  const key = `${playoff}|${fold}`;
  let found = ready.get(key);
  if (!found) {
    const { overtime, ...own } = base.seasons[season]!;
    const fit: Fit = { ...base, ...own, overtime_start: overtime[playoff]! };
    if (fold >= 0) fit.ending = endingOf(season, fold);
    ready.set(key, (found = { fit, answer: engine(fit) }));
  }
  return found;
}

for (let i = 0; i < count; i++) {
  const at = (name: string) => rows[name]![i] as number;
  const late = needsEnding({ quarter: at("quarter"), secondsLeft: at("seconds_left") });
  const { fit, answer } = rules(at("season"), at("playoff"), late ? at("fold") : -1);
  const down = at("down"); // 0 is a kickoff, seen from the team receiving it
  const s: Fourth = {
    moment: (down || 1) as 1 | 2 | 3 | 4,
    quarter: at("quarter") as 1 | 2 | 3 | 4,
    secondsLeft: at("seconds_left"),
    scoreDiff: at("score_diff"),
    favoredBy: at("favored_by"),
    total: at("total"),
    yardsToGoal: at("yards_to_goal") || 75,
    yardsToGo: at("yards_to_go") || 10,
    roof: rows.roof[i]!,
    home: at("home"),
    timeouts: at("timeouts"),
    opponentTimeouts: at("opponent_timeouts"),
    receivesSecondHalf: at("receives_second_half") === 1,
  };
  const firstHalf = s.quarter <= 2;
  const side = {
    firstHalf,
    diff: s.scoreDiff,
    favored: s.favoredBy,
    home: s.home,
    timeouts: s.timeouts,
    opponentTimeouts: s.opponentTimeouts,
    secondHalfBall: firstHalf && s.receivesSecondHalf ? 1 : 0,
  };
  if (down === 0) {
    result[3 * i] = winModel(fit).kickoff(side, s.secondsLeft, at("free_kick") === 1);
    continue;
  }
  const { values, usual } = answer(s);
  if (down === 4) {
    // Only fourth downs with no choice to grade, such as a penalty before the snap.
    result[3 * i] = Math.max(values.go ?? 0, values.field_goal ?? 0, values.punt ?? 0);
    continue;
  }
  const mix = usual!.run! * values.run! + usual!.pass! * values.pass!;
  const kick = s.secondsLeft <= LAST_KICK ? (values.field_goal ?? 0) : 0;
  const fresh = down === 1 && s.yardsToGo === Math.min(10, s.yardsToGoal);
  result[3 * i] = fresh
    ? winModel(fit).firstDownsAt(side, [s.secondsLeft], [s.yardsToGoal])[0]!
    : Math.max(mix, kick);
  result[3 * i + 1] = values.run!;
  result[3 * i + 2] = values.pass!;
}
writeFileSync(out, new Uint8Array(result.buffer));
