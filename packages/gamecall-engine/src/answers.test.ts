/**
 * Shared links carry `ANSWERS`, so an old link can say its answer may have changed. If this fails
 * because the code now answers differently, add one to `ANSWERS` and update the snapshot. A refit
 * changes the numbers too, but links notice new model files on their own: just update the snapshot.
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { gunzip, readFits } from "./fit";
import { engine } from "./fourth";
import { DEFAULT, stateOf, type Situation } from "./situation";
import { ANSWERS, conclude } from "./summary";

const load = async (name: string) => {
  const file = readFileSync(new URL(`../../../data/nfl/gamecall/${name}`, import.meta.url));
  return readFits(await gunzip(new Uint8Array(file).buffer)).map(engine);
};
const STATES: Record<string, Partial<Situation>> = {
  "4th and 2, tied late": {},
  "4th and 12, own 20": { quarter: 1, yardsToGo: 12, yardsToGoal: 80 },
  "4th and goal": { quarter: 2, yardsToGo: 1, yardsToGoal: 1 },
  "last minute, down 2": { minutes: 0, seconds: 50, score: { home: 18, away: 20 } },
  try: { moment: "try" },
  kickoff: { moment: "kickoff" },
  "overtime, first possession": { quarter: 5, minutes: 5, yardsToGoal: 30 },
  "overtime, next score wins": { quarter: 5, minutes: 5, firstDrive: false },
  "overtime try, down 2": { quarter: 5, moment: "try", score: { home: 26, away: 28 } },
  "1st and 10": { moment: 1, yardsToGo: 10 },
};

it("answers as it did when ANSWERS was last changed", async () => {
  const [main] = await load("model.bin.gz");
  const draws = await load("draws.bin.gz");
  const said = Object.entries(STATES).map(([name, change]) => {
    const state = stateOf({ ...DEFAULT, ...change }, { spread: 1.5, total: 45 });
    const { summary } = conclude(
      state,
      main!(state),
      draws.map((d) => d(state).values),
    );
    const rows = summary.rows.map((r) => `${r.action} ${(100 * r.win).toFixed(1)}`);
    return `${name}: ${summary.label}, ${rows.join(", ")}`;
  });
  expect({ ANSWERS, said }).toMatchInlineSnapshot(`
    {
      "ANSWERS": 4,
      "said": [
        "4th and 2, tied late: clear, go 58.1, field_goal 52.1, punt 50.2",
        "4th and 12, own 20: clear, punt 51.9, go 48.9",
        "4th and goal: clear, go 65.1, field_goal 61.0, punt 54.1",
        "last minute, down 2: null, go 39.9, field_goal 36.1, punt 22.4",
        "try: close, kick_one 51.2, go_two 51.2",
        "kickoff: null, deep 45.2, onside 40.3",
        "overtime, first possession: null, go 58.1, field_goal 58.0, punt 49.9",
        "overtime, next score wins: close, go 64.8, field_goal 63.2, punt 49.9",
        "overtime try, down 2: clear, go_two 18.3, kick_one 0.0",
        "1st and 10: null, pass 66.5, run 66.3",
      ],
    }
  `);
});
