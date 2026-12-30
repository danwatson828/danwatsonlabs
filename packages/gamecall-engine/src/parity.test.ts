/** The TypeScript engine against the Python one, on 400 fourth downs written by export_web.py. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gunzip, readFits } from "./fit";
import { endings, engine, type Fourth, type Roof } from "./fourth";
import { lateWarning } from "./warning";
import { winModel } from "./win";

const DATA = new URL("../../../data/nfl/gamecall/", import.meta.url);
/** 0.01 points of win probability. The page shows tenths of a point. */
const TOLERANCE = 1e-4;

interface Row {
  quarter: 1 | 2 | 3 | 4;
  seconds_left: number;
  score_diff: number;
  favored_by: number;
  total: number;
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
  tries: [number, number][];
  kickoffs: [number, number][];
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
  total: r.total,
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
    const got = [success.go, success.field_goal, v.go, v.field_goal, v.punt].map((x) => x ?? null);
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
  // Down 2, own 35, 4th and 16, 0:48 left: a punt by 0.9 points, where going is surely right.
  const [shipped] = await load("model.bin.gz");
  const f: Fourth = {
    quarter: 4,
    secondsLeft: 48,
    scoreDiff: -2,
    favoredBy: 0,
    total: 44,
    yardsToGoal: 65,
    yardsToGo: 16,
    roof: "outdoors",
    home: 0.5,
    timeouts: 3,
    opponentTimeouts: 3,
    receivesSecondHalf: null,
  };
  const { values } = engine(shipped!)(f);
  expect((values.punt! - values.go!) * 100).toBeCloseTo(0.9, 0);
  expect(lateWarning(f)).not.toBeNull();
});

it("gives every option endings that add up to 1 and agree with its success rate", async () => {
  const [shipped] = await load("model.bin.gz");
  for (const row of checks.states.slice(0, 60)) {
    const next = endings(shipped!)(state(row));
    const { success } = engine(shipped!)(state(row));
    expect(next.field_goal === null).toBe(success.field_goal === null);
    for (const option of Object.values(next)) {
      if (!option) continue;
      expect(option.results.reduce((a, r) => a + r.chance, 0)).toBeCloseTo(1, 6);
      for (const spot of option.spots) expect(spot.yardsToGoal % 1).toBe(0);
    }
    const kept = next
      .go!.results.filter((r) => r.result === "first_down" || r.result === "touchdown")
      .reduce((a, r) => a + r.chance, 0);
    expect(kept).toBeCloseTo(success.go!, 6);
  }
});

it("matches Python on tries after a touchdown and on kickoffs", async () => {
  const [shipped] = await load("model.bin.gz");
  const answer = engine(shipped!);
  const far: unknown[] = [];
  const near = (x: number | null | undefined, y: number) => Math.abs((x ?? 9) - y) <= TOLERANCE;
  checks.tries.forEach(([one, two], i) => {
    const s = state(checks.states[i]!);
    const t = answer({ ...s, moment: "try" }).values;
    const k = answer({ ...s, moment: "kickoff" }).values;
    const [deep, onside] = checks.kickoffs[i]!;
    if (!near(t.kick_one, one) || !near(t.go_two, two)) far.push({ s, t, one, two });
    if (!near(k.deep, deep) || !near(k.onside, onside)) far.push({ s, k, deep, onside });
  });
  expect(far.slice(0, 3)).toEqual([]);
});

it("reads a past season's overtime from its table, with the two sides adding up to one", async () => {
  const [shipped] = await load("model.bin.gz");
  const fit = { ...shipped!, overtime_start: { favored: [0, 4, 8], chance: [0.5, 0.6, 0.7] } };
  const tied = (favored: number) =>
    winModel(fit).firstDownsAt(
      {
        firstHalf: false,
        diff: 0,
        favored,
        home: 0.5,
        timeouts: 3,
        opponentTimeouts: 3,
        secondHalfBall: 0,
      },
      [0],
      [50],
    )[0]!;
  expect(tied(2)).toBeCloseTo(0.55, 10);
  expect(tied(2) + tied(-2)).toBeCloseTo(1, 10);
  expect(tied(20)).toBeCloseTo(0.7, 10); // past the table's end
});
