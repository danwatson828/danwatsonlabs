/** The nearest change that puts another option ahead, and how often a try has to work. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { gunzip, readFits } from "./fit";
import { flips } from "./flips";
import { engine, type Answer, type Fourth } from "./fourth";
import { DEFAULT, problems, stateOf, type Situation } from "./situation";

const file = readFileSync(new URL("../../../data/nfl/gamecall/model.bin.gz", import.meta.url));
const [fit] = readFits(await gunzip(new Uint8Array(file).buffer));
const answer = engine(fit!);
const line = { spread: 1.5, total: 45 };
const at = (change: Partial<Situation> = {}): Situation => ({ ...DEFAULT, ...change });
const best = (s: Situation) => {
  const { values } = answer(stateOf(s, line));
  return Object.entries(values).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]![0];
};

it("finds the nearest flip and nothing nearer", async () => {
  // A made-up model: go when it's 4 yards or shorter and there are more than 2 minutes left.
  const toy = (s: Fourth): Answer => {
    const go = s.yardsToGo <= 4 && s.secondsLeft > 120 && s.scoreDiff < 5;
    return { values: { go: go ? 0.6 : 0.4, punt: 0.5 }, success: {} };
  };
  const found = (await flips(toy, at(), line))!;
  expect(found.map((f) => [f.change, f.action])).toEqual([
    ["4th and 5", "punt"],
    ["KC up 5", "punt"],
    [expect.stringMatching(/^(2:00|1:[45]\d) left in the 4th$/), "punt"],
  ]);
});

it("finds a shorter distance from a long one, and one that only 4th and 1 flips", async () => {
  const shortest =
    (upTo: number) =>
    (s: Fourth): Answer => ({
      values: { go: s.yardsToGo <= upTo ? 0.6 : 0.4, punt: 0.5 },
      success: {},
    });
  const change = async (upTo: number, yardsToGo: number) =>
    (await flips(shortest(upTo), at({ yardsToGo }), line))!.map((f) => f.change);
  expect(await change(4, 20)).toEqual(["4th and 4"]);
  for (const yardsToGo of [5, 6, 7, 10, 25])
    expect(await change(1, yardsToGo)).toEqual(["4th and 1"]);
});

it("only offers flips that can happen and that the model agrees with", async () => {
  const states = [
    at(),
    at({ yardsToGoal: 3, yardsToGo: 3, score: { home: 0, away: 3 } }),
    at({ yardsToGoal: 97, yardsToGo: 9, quarter: 2, minutes: 0, seconds: 20 }),
    at({ moment: "try", score: { home: 6, away: 0 }, timeouts: { home: 0, away: 1 } }),
    at({ moment: "kickoff", quarter: 1, minutes: 15, seconds: 0, score: { home: 0, away: 0 } }),
  ];
  for (const s of states)
    for (const f of (await flips(answer, s, line))!) {
      expect(problems(f.situation)).toEqual([]);
      expect(best(f.situation)).toBe(f.action);
      expect(f.action).not.toBe(best(s));
    }
});

it("has nothing to flip for a run or a pass", async () => {
  expect(await flips(answer, at({ moment: 1, yardsToGo: 10 }), line)).toEqual([]);
});

it("stops when a newer question comes in", async () => {
  expect(await flips(answer, at(), line, async () => false)).toBeNull();
});

it("puts the break-even rate where the two options are worth the same", () => {
  for (const s of [at(), at({ yardsToGo: 9 }), at({ yardsToGoal: 2 }), at({ moment: "try" })]) {
    const state = stateOf(s, line);
    const { values } = answer(state);
    const { action, versus, model, needs } = answer.breakEven(state)!;
    // Going is ahead exactly when the model expects it to work more often than it needs to.
    expect(model > needs).toBe(values[action]! > values[versus]!);
  }
  // Down 2 with no time left, a kick can't tie it: two is right however rarely it works.
  const last = at({ moment: "try", score: { home: 18, away: 20 }, minutes: 0, seconds: 1 });
  expect(answer.breakEven(stateOf(last, line))!.needs).toBeLessThan(0.05);
  expect(answer.breakEven(stateOf(at({ moment: "kickoff" }), line))).toBeNull();
});
