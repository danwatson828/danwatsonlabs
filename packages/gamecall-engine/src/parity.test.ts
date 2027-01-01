/** The TypeScript engine against the Python one, on 400 fourth downs written by export_web.py. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allFits } from "./files";
import type { Fit } from "./fit";
import { endings, engine, type Answer, type Fourth, type Roof } from "./fourth";
import { winModel } from "./win";

const DATA = new URL("../../../data/nfl/gamecall/", import.meta.url);
/** 0.01 points of win probability. The page shows tenths of a point. */
const TOLERANCE = 1e-4;

interface Row {
  quarter: 1 | 2 | 3 | 4 | 5;
  possession?: 1 | 2 | 3;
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
  overtime: {
    states: (Row & { possession: 1 | 2 | 3 })[];
    shipped: Python;
    draws: Record<string, Python>;
    tries: { state: Row & { possession: 1 | 2 | 3 }; values: [number, number] }[];
  };
};
const state = (r: Row): Fourth => ({
  quarter: r.quarter,
  ...(r.possession ? { possession: r.possession } : {}),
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
function compare(answer: ReturnType<typeof engine>, python: Python, rows = checks.states) {
  let worst = 0;
  const far: unknown[] = [];
  python.forEach((expected, i) => {
    const row = rows[i]!;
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
  const { shipped, draws } = await allFits();

  it("with the shipped fit", () => {
    const { far } = compare(engine(shipped), checks.shipped);
    expect(far.slice(0, 5)).toEqual([]);
  });

  it.each(Object.entries(checks.draws))("with draw %s", (number, python) => {
    expect(compare(engine(draws[Number(number)]!), python).far.slice(0, 5)).toEqual([]);
  });
});

describe("matches the Python engine in overtime", async () => {
  const { shipped, draws } = await allFits();
  const { overtime } = checks;

  it("on fourth downs, with the shipped fit and two draws", () => {
    const fits = Object.entries(overtime.draws).map(([i, python]) => [draws[Number(i)]!, python]);
    for (const [fit, python] of [[shipped, overtime.shipped], ...fits] as [Fit, Python][])
      expect(compare(engine(fit), python, overtime.states).far.slice(0, 5)).toEqual([]);
  });
  it("on tries after a touchdown", () => {
    const answer = engine(shipped);
    for (const { state: row, values } of overtime.tries) {
      const got = answer({ ...state(row), moment: "try" }).values;
      expect(got.kick_one).toBeCloseTo(values[0], 4);
      expect(got.go_two).toBeCloseTo(values[1], 4);
    }
  });
});

it("follows overtime's rules", async () => {
  const { shipped } = await allFits();
  const answer = engine(shipped);
  const down = (possession: 1 | 2 | 3, scoreDiff: number, more: Partial<Fourth> = {}) =>
    answer({
      quarter: 5,
      possession,
      secondsLeft: 300,
      scoreDiff,
      favoredBy: 0,
      total: 44,
      yardsToGoal: 5,
      yardsToGo: 5,
      roof: "dome",
      home: 0.5,
      timeouts: 2,
      opponentTimeouts: 2,
      receivesSecondHalf: null,
      ...more,
    });
  // NFL rule 16-1-3: both teams get the ball, and any score wins after that.
  const [first, answering, later] = [down(1, 0), down(2, -7), down(3, 0)];
  expect(later.values.field_goal!).toBeGreaterThan(0.96);
  expect(first.values.field_goal!).toBeLessThan(0.8);
  // Down 7 on the drive that has to answer, a kick or a punt can only lose (bar a flag or a muff).
  expect(answering.values.field_goal!).toBeLessThan(0.05);
  expect(answering.values.punt!).toBeLessThan(0.1);
  // Trailed by 8 and scored: only the two keeps it alive. Level already: any point wins.
  const chase = down(2, -2, { moment: "try" }).values;
  expect(chase.kick_one).toBe(0);
  expect(chase.go_two!).toBeGreaterThan(0.1);
  expect(down(2, 0, { moment: "try" }).values.kick_one!).toBeGreaterThan(0.95);
  // With no time left a tie is half a win.
  expect(down(2, -1, { moment: "try", secondsLeft: 0 }).values.kick_one!).toBeCloseTo(
    shipped.extra_point / 2,
  );
});

it("no longer prefers a punt that gives the game away", async () => {
  // Down 2, own 35, 4th and 16, 0:48 left. The usual model alone has a punt ahead by 0.9 points.
  const { shipped } = await allFits();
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
  const lead = ({ values }: Answer) => (values.go! - values.punt!) * 100;
  expect(lead(engine({ ...shipped, ending: undefined })(f))).toBeCloseTo(-0.9, 0);
  expect(lead(engine(shipped)(f))).toBeGreaterThan(3);
});

it("gives every option endings that add up to 1 and agree with its success rate", async () => {
  const { shipped } = await allFits();
  for (const row of checks.states.slice(0, 60)) {
    const next = endings(shipped)(state(row));
    const { success } = engine(shipped)(state(row));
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
  const { shipped } = await allFits();
  const answer = engine(shipped);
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
  const { shipped } = await allFits();
  const fit = { ...shipped, overtime_start: { favored: [0, 4, 8], chance: [0.5, 0.6, 0.7] } };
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

it("doesn't let overtime run out after a first down at the goal line", async () => {
  const answer = engine((await allFits()).shipped);
  const go = (yardsToGo: number) =>
    answer({
      quarter: 5,
      possession: 2,
      secondsLeft: 17,
      scoreDiff: -6,
      favoredBy: 0,
      total: 45,
      yardsToGoal: 3,
      yardsToGo,
      roof: "outdoors",
      home: 1,
      timeouts: 1,
      opponentTimeouts: 1,
      receivesSecondHalf: null,
    }).values.go!;
  // Needing a yard less was 23 points worse when the clock ran as it does mid-game.
  expect(go(1)).toBeGreaterThan(go(2) - 0.15);
});

it("brings the last two minutes in without a jump", async () => {
  const { shipped } = await allFits();
  const [mixed, usual] = [engine(shipped), engine({ ...shipped, ending: undefined })];
  const row = checks.states.find((r) => r.quarter === 4 && Math.abs(r.score_diff) <= 3)!;
  const apart = (secondsLeft: number) => {
    const s = { ...state(row), secondsLeft };
    return Math.abs(mixed(s).values.go! - usual(s).values.go!);
  };
  expect(apart(300)).toBe(0);
  expect(apart(121)).toBeLessThan(0.005);
});
