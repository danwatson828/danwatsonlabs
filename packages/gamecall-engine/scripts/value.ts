/**
 * Values past decisions with one fitted version of the models, for pipelines/nfl/coaches.
 *
 *     node scripts/value.ts <version.bin.gz> <rows.json> <out.bin> <late.json>
 *
 * The app's own engine does the work, handed each season's rules and rates. Rows come in as columns.
 * Out go six numbers a row: up to three options' chances of winning, the first two's chances of
 * success, and the chance of winning in the state the play led to. A blank is NaN.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import type { Fit } from "../src/fit";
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
};
type Columns = Record<string, (number | null)[]> & { roof: Roof[]; after: (string | null)[] };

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
const count = rows.after.length;
const result = new Float64Array(6 * count).fill(NaN);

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
  const state: Fourth = {
    moment: at("is_try") ? "try" : 4,
    quarter: at("quarter") as 1 | 2 | 3 | 4,
    secondsLeft: at("seconds_left"),
    scoreDiff: at("score_diff"),
    favoredBy: at("favored_by"),
    total: at("total"),
    yardsToGoal: at("yards_to_goal"),
    yardsToGo: at("yards_to_go") ?? 0,
    roof: rows.roof[i]!,
    home: at("home"),
    timeouts: at("timeouts"),
    opponentTimeouts: at("opponent_timeouts"),
    receivesSecondHalf: at("receives_second_half") === 1,
  };
  if (at("decides")) {
    const { values, success } = answer(state);
    const some = at("is_try")
      ? [values.kick_one, values.go_two, null, success.kick_one, success.go_two]
      : [values.go, values.field_goal, values.punt, success.go, success.field_goal];
    some.forEach((v, j) => (result[6 * i + j] = v ?? NaN));
  }

  const after = rows.after[i];
  if (!after || after === "final") continue;
  const ours = at("after_mine") === 1;
  const quarter = at("after_quarter");
  const firstHalf = quarter <= 2;
  const mine = state.receivesSecondHalf && firstHalf ? 1 : 0;
  const side = {
    firstHalf,
    diff: at("after_diff"),
    favored: ours ? state.favoredBy : -state.favoredBy,
    home: ours ? state.home : 1 - state.home,
    timeouts: at("after_timeouts"),
    opponentTimeouts: at("after_opponent_timeouts"),
    secondHalfBall: firstHalf ? (ours ? mine : 1 - mine) : 0,
  };
  const win = winModel(fit);
  const left = at("after_seconds");
  const p =
    after === "first_down"
      ? win.firstDownsAt(side, [left], [at("after_spot")])[0]!
      : after === "touchdown"
        ? win.touchdown(side, left)
        : win.kickoff(side, left, after === "free_kick");
  result[6 * i + 5] = ours ? p : 1 - p;
}
writeFileSync(out, new Uint8Array(result.buffer));
