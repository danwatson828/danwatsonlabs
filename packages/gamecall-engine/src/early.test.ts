/**
 * First to third down has no Python twin to match, so it's checked against what's already trusted:
 * the win probability model at the start of a series, and plain football sense.
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { gunzip, readFits } from "./fit";
import { endings, engine, type Fourth, type Moment } from "./fourth";
import { summarize } from "./summary";
import { winModel } from "./win";

const file = readFileSync(new URL("../../../data/nfl/gamecall/model.bin.gz", import.meta.url));
const [fit] = readFits(await gunzip(new Uint8Array(file).buffer));
const answer = engine(fit!);

const at = (moment: Moment, change: Partial<Fourth> = {}): Fourth => ({
  moment,
  quarter: 3,
  secondsLeft: 1200,
  scoreDiff: 0,
  favoredBy: 0,
  total: 45,
  yardsToGoal: 60,
  yardsToGo: 10,
  roof: "outdoors",
  home: 0.5,
  timeouts: 3,
  opponentTimeouts: 3,
  receivesSecondHalf: null,
  ...change,
});
/** The chance to win if the team calls plays the way teams do. */
const usual = (s: Fourth) => {
  const { values, usual } = answer(s);
  return usual!.run! * values.run! + usual!.pass! * values.pass!;
};

it("agrees with the win probability model at first and ten", () => {
  const gaps: number[] = [];
  for (const yardsToGoal of [85, 75, 60, 45, 30, 15])
    for (const scoreDiff of [-10, -4, 0, 4, 10])
      for (const [quarter, secondsLeft] of [
        [1, 1500],
        [2, 400],
        [3, 1200],
        [4, 700],
        [4, 300],
      ] as const) {
        const s = at(1, {
          yardsToGoal,
          scoreDiff,
          quarter,
          secondsLeft,
          receivesSecondHalf: quarter <= 2 ? false : null,
        });
        const model = winModel(fit!).firstDownsAt(
          {
            firstHalf: quarter <= 2,
            diff: scoreDiff,
            favored: 0,
            home: 0.5,
            timeouts: 3,
            opponentTimeouts: 3,
            secondHalfBall: 0,
          },
          [secondsLeft],
          [yardsToGoal],
        )[0]!;
        gaps.push(usual(s) - model);
      }
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const size = gaps.reduce((a, b) => a + Math.abs(b), 0) / gaps.length;
  expect(Math.abs(mean)).toBeLessThan(0.01);
  expect(size).toBeLessThan(0.02);
});

it("ends a series the way the full fourth-down models do", () => {
  // The same run or pass on third down, valued once here and once with the next down in full.
  let gap = 0;
  let n = 0;
  for (const yardsToGoal of [80, 60, 45, 35, 20, 8])
    for (const yardsToGo of [1, 4, 8]) {
      const { values } = answer(at(4, { yardsToGoal, yardsToGo }));
      const best = Math.max(...Object.values(values).filter((v) => v !== null));
      const short = answer.lastDown(at(4, { yardsToGoal, yardsToGo }));
      gap += Math.abs(best - short);
      n++;
    }
  expect(gap / n).toBeLessThan(0.01);
});

it("likes shorter distances, later downs less, and better field position", () => {
  for (const moment of [1, 2, 3] as const) {
    expect(usual(at(moment, { yardsToGo: 3 }))).toBeGreaterThan(usual(at(moment)));
    expect(usual(at(moment, { yardsToGoal: 40 }))).toBeGreaterThan(usual(at(moment)));
  }
  expect(usual(at(2))).toBeGreaterThan(usual(at(3)));
});

it("knows a few things every fan does", () => {
  // Third and 1 is a running down. Third and 10 is not.
  const short = answer(at(3, { yardsToGo: 1 }));
  expect(short.success.run!).toBeGreaterThan(short.success.pass!);
  const long = answer(at(3));
  expect(long.success.pass!).toBeGreaterThan(long.success.run! + 0.1);
  expect(long.values.pass!).toBeGreaterThan(long.values.run!);
  // Up 3 with 1:50 left and no timeouts to stop it, keep the clock running.
  const lead = answer(at(2, { quarter: 4, secondsLeft: 110, scoreDiff: 3, opponentTimeouts: 0 }));
  expect(lead.values.run!).toBeGreaterThan(lead.values.pass!);
  // Down 2 at the 20 with 5 seconds left, kick it on any down.
  const last = answer(at(1, { quarter: 4, secondsLeft: 5, scoreDiff: -2, yardsToGoal: 20 }));
  expect(last.values.field_goal!).toBeGreaterThan(last.values.pass! + 0.3);
  // Down 2 after a last-gasp touchdown, only two points tie it.
  const tie = answer(at("try", { quarter: 4, secondsLeft: 20, scoreDiff: -2 }));
  expect(tie.values.go_two!).toBeGreaterThan(tie.values.kick_one! + 0.1);
  // Down 7 with 40 seconds left and no timeouts, a deep kick gives the game away.
  const desperate = answer(
    at("kickoff", { quarter: 4, secondsLeft: 40, scoreDiff: -7, timeouts: 0 }),
  );
  expect(desperate.values.onside!).toBeGreaterThan(desperate.values.deep!);
  const early = answer(at("kickoff", { yardsToGo: 10 }));
  expect(early.values.deep!).toBeGreaterThan(early.values.onside!);
});

it("says what teams do on early downs, not what to do", () => {
  const main = answer(at(3));
  const { headline, detail, rows } = summarize(main, [main.values, main.values], {
    win: 0,
    gap: 0,
  });
  expect(headline).toMatch(/^Teams pass \d+% of the time here\.$/);
  expect(detail).toMatch(/^Passes have worked out better/);
  expect(rows.map((r) => r.action)).toEqual(["pass", "run"]); // no kick with a half to play
});

it("gives runs and passes endings that add up", () => {
  for (const moment of [1, 2, 3] as const)
    for (const yardsToGoal of [99, 60, 18, 3]) {
      const s = at(moment, { yardsToGoal, yardsToGo: Math.min(10, yardsToGoal) });
      const next = endings(fit!)(s);
      for (const call of ["run", "pass"] as const) {
        const { results, spots } = next[call]!;
        expect(results.reduce((a, r) => a + r.chance, 0)).toBeCloseTo(1, 6);
        expect(spots.every((x) => x.yardsToGoal >= 1 && x.yardsToGoal <= 99)).toBe(true);
      }
    }
});
