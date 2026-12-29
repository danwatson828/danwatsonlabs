/** The TypeScript engine against the Python one, on 400 fourth downs written by export_web.py. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gunzip, readFits } from "./fit";
import { engine, type Fourth, type Roof } from "./fourth";
import { DEFAULT, toFourth } from "./situation";
import { lateWarning } from "./warning";

const DATA = new URL("../../../data/nfl/gamecall/", import.meta.url);
/** 0.01 points of win probability. The page shows tenths of a point. */
const TOLERANCE = 1e-4;

interface Row {
  quarter: 1 | 2 | 3 | 4;
  seconds_left: number;
  score_diff: number;
  favored_by: number;
  yards_to_goal: number;
  yards_to_go: number;
  roof: Roof;
  home: number;
  timeouts: number;
  opponent_timeouts: number;
  receives_second_half: boolean | null;
}
type Python = (number | null)[][];
const checks = JSON.parse(readFileSync(new URL("checks.json", DATA), "utf8")) as {
  states: Row[];
  shipped: Python;
  draws: Record<string, Python>;
};
const load = async (name: string) => {
  const file = readFileSync(new URL(name, DATA));
  return readFits(await gunzip(new Uint8Array(file).buffer));
};
const state = (r: Row): Fourth => ({
  quarter: r.quarter,
  secondsLeft: r.seconds_left,
  scoreDiff: r.score_diff,
  favoredBy: r.favored_by,
  yardsToGoal: r.yards_to_goal,
  yardsToGo: r.yards_to_go,
  roof: r.roof,
  home: r.home,
  timeouts: r.timeouts,
  opponentTimeouts: r.opponent_timeouts,
  receivesSecondHalf: r.receives_second_half,
});

/** The largest gap from Python across every state and number, and which ones are too far apart. */
function compare(answer: ReturnType<typeof engine>, python: Python) {
  let worst = 0;
  const far: unknown[] = [];
  python.forEach((expected, i) => {
    const row = checks.states[i]!;
    const { values: v, success } = answer(state(row));
    const got = [success.go, success.field_goal, v.go, v.field_goal, v.punt];
    got.forEach((x, j) => {
      const gap =
        x === null || expected[j] === null ? Number(x !== expected[j]) : Math.abs(x - expected[j]!);
      worst = Math.max(worst, gap);
      if (!(gap <= TOLERANCE)) far.push({ row, j, x, python: expected[j] });
    });
  });
  return { worst, far };
}

describe("matches the Python engine to 0.01 points", async () => {
  const [shipped] = await load("model.bin.gz");
  const draws = await load("draws.bin.gz");

  it("with the shipped fit", () => {
    const { far } = compare(engine(shipped!), checks.shipped);
    expect(far.slice(0, 5)).toEqual([]);
  });

  it.each(Object.entries(checks.draws))("with draw %s", (number, python) => {
    expect(compare(engine(draws[Number(number)]!), python).far.slice(0, 5)).toEqual([]);
  });
});

it("reproduces the known late-game mistake the warning is for", async () => {
  // Down 2, own 35, 4th and 16, 0:48 left: a punt by 1.6 points, where going is surely right.
  const [shipped] = await load("model.bin.gz");
  const s = { ...DEFAULT, quarter: 4, minutes: 0, seconds: 48, margin: -2 } as const;
  const f = toFourth({ ...s, yardsToGoal: 65, yardsToGo: 16, place: "neutral" });
  const { values } = engine(shipped!)(f);
  expect((values.punt! - values.go!) * 100).toBeCloseTo(1.6, 0);
  expect(lateWarning(f)).not.toBeNull();
});
