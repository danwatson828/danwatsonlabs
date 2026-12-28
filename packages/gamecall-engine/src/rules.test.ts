/** What the page may say: which situations it refuses, how it words an answer, when it warns. */
import { describe, expect, it } from "vitest";
import { DEFAULT, problems, toFourth, type Situation } from "./situation";
import { quantile, summarize } from "./summary";
import { lateWarning } from "./warning";
import type { Answer, Values } from "./fourth";

const at = (change: Partial<Situation>): Situation => ({ ...DEFAULT, ...change });

describe("impossible situations", () => {
  it("accepts the default, and ordinary ones", () => {
    expect(problems(DEFAULT)).toEqual([]);
    expect(problems(at({ quarter: 4, minutes: 0, seconds: 1 }))).toEqual([]);
    expect(problems(at({ yardsToGoal: 5, yardsToGo: 5 }))).toEqual([]);
    expect(problems(at({ quarter: 2, minutes: 15, seconds: 0 }))).toEqual([]);
  });
  it.each<[string, Partial<Situation>, RegExp]>([
    ["past the goal line", { yardsToGoal: 5, yardsToGo: 10 }, /goal line is only 5 yards away/],
    ["quarter over", { minutes: 0, seconds: 0 }, /0:00/],
    ["too long a quarter", { minutes: 15, seconds: 1 }, /15 minutes/],
    ["not a time", { minutes: 3, seconds: 75 }, /0 to 59/],
    ["blank clock", { minutes: Number.NaN }, /clock/i],
    // NFL rule 7: a new series starts at the 1 or farther out, with ten yards to gain.
    ["line to gain too far back", { yardsToGoal: 95, yardsToGo: 1 }, /own 11/],
    ["opening snap", { quarter: 1, minutes: 15, seconds: 0 }, /kickoff/],
    ["opening snap, second half", { quarter: 3, minutes: 15, seconds: 0 }, /kickoff/],
    ["timeouts", { timeouts: 4 }, /timeouts/],
  ])("refuses: %s", (_, change, why) => {
    expect(problems(at(change)).join(" ")).toMatch(why);
  });
  it("allows fourth and long backed up to the goal line", () => {
    expect(problems(at({ yardsToGoal: 99, yardsToGo: 10 }))).toEqual([]);
    expect(problems(at({ yardsToGoal: 99, yardsToGo: 9 }))).not.toEqual([]);
  });
  it("counts the clock over the half and drops the kickoff question after halftime", () => {
    const first = toFourth(at({ quarter: 1, minutes: 5, seconds: 30, secondHalfKick: "us" }));
    expect([first.secondsLeft, first.receivesSecondHalf]).toEqual([1230, true]);
    const last = toFourth(at({ quarter: 4, minutes: 5, seconds: 30, secondHalfKick: "us" }));
    expect([last.secondsLeft, last.receivesSecondHalf]).toEqual([330, null]);
  });
});

const answer = (go: number, field_goal: number | null, punt: number): Answer => ({
  values: { go, field_goal, punt },
  success: { go: 0.6, field_goal: field_goal === null ? null : 0.8, punt: null },
});
/** Fifty draws where each option moves around its value by up to `noise`, together or apart. */
const spread = (a: Answer, noise: Partial<Record<keyof Values, number>>, shared = 0): Values[] =>
  Array.from({ length: 50 }, (_, i) => {
    const t = (2 * i) / 49 - 1;
    const move = (k: keyof Values) =>
      a.values[k] === null ? null : a.values[k] + shared * t + (noise[k] ?? 0) * t;
    return { go: move("go"), field_goal: move("field_goal"), punt: move("punt") };
  });

describe("the answer", () => {
  it("reads a range the way numpy does", () => {
    expect(quantile([3, 1, 2, 4], 0.05)).toBeCloseTo(1.15);
    expect(quantile([3, 1, 2, 4], 0.95)).toBeCloseTo(3.85);
  });
  it("compares options within a draw, so shared movement cancels", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, {}, 0.1));
    const go = s.rows.find((r) => r.action === "go")!;
    expect(go.winRange![1] - go.winRange![0]).toBeGreaterThan(0.15);
    expect(go.gapRange![0]).toBeCloseTo(0.03);
    expect(go.gapRange![1]).toBeCloseTo(0.03);
    expect(s.close).toEqual([]);
    expect(s.headline).toMatch(/^Go for it\./);
  });
  it("sets the best against the runner-up and the rest against the best", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, {}));
    expect(s.rows.map((r) => [r.action, r.versus, Math.round(r.gap * 1000)])).toEqual([
      ["go", "field_goal", 30],
      ["field_goal", "go", -30],
      ["punt", "go", -100],
    ]);
  });
  it("won't separate options when the gap's range includes zero", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, { field_goal: 0.05 }));
    expect(s.close).toEqual(["field_goal"]);
    expect(s.headline).toMatch(/too close to separate/i);
    expect(s.headline).toMatch(/going for it/i);
    expect(s.headline).toMatch(/field goal/i);
    expect(s.detail).toMatch(/punt/i);
  });
  it("won't separate a gap under half a point, however sure", () => {
    const a = answer(0.5, 0.496, 0.3);
    expect(summarize(a, spread(a, {})).close).toEqual(["field_goal"]);
  });
  it("names no pick when everything is close", () => {
    const a = answer(0.5, 0.499, 0.498);
    expect(summarize(a, spread(a, {})).headline).toMatch(/all three/);
  });
  it("leaves out a kick that isn't offered", () => {
    const a = answer(0.4, null, 0.45);
    const s = summarize(a, spread(a, {}));
    expect(s.rows.map((r) => r.action)).toEqual(["punt", "go"]);
    expect(s.headline).toMatch(/^Punt\./);
  });
  it("doesn't call anything before the ranges are in", () => {
    const s = summarize(answer(0.5, 0.4, 0.3), null);
    expect(s.rows[0]!.gapRange).toBeNull();
    expect(s.headline).toMatch(/ahead/);
    expect(s.headline).not.toMatch(/^Go for it\./);
  });
  it("never uses the step 5 labels", () => {
    const a = answer(0.5, 0.47, 0.4);
    for (const noise of [0, 0.05, 0.2]) {
      const s = summarize(a, spread(a, { field_goal: noise, punt: noise }));
      expect(`${s.headline} ${s.detail}`).not.toMatch(/\bclear\b|\bclose:|\bclose call\b/i);
    }
  });
  it("backs off its pick when the situation has a warning", () => {
    const a = answer(0.4, null, 0.45);
    expect(summarize(a, spread(a, {}), true).headline).toMatch(/leans toward.*punt.*don't rely/i);
  });
});

describe("the late-game warning (docs/evals/nfl-win-probability-v0.md, Known limits)", () => {
  const late = (change: Partial<Situation>) =>
    lateWarning(toFourth(at({ quarter: 4, minutes: 0, seconds: 48, margin: -2, ...change })));
  it("covers down 2, own 35, 4th and 16, 0:48 left", () => {
    const w = late({ yardsToGoal: 65, yardsToGo: 16 });
    expect(w?.reasons.join(" ")).toMatch(/punt/i);
  });
  it("covers a trailing team far from scoring with seconds left", () => {
    const w = late({ seconds: 9, margin: -1, yardsToGoal: 60, timeouts: 0 });
    expect(w?.reasons.join(" ")).toMatch(/7%.*2%/);
  });
  it("covers the play before, which leaves under ten seconds", () => {
    expect(late({ seconds: 15 })?.reasons.join(" ")).toMatch(/7%.*2%/);
  });
  it("covers the leader's side of the same mistake, and ties", () => {
    expect(late({ margin: 3 })).not.toBeNull();
    expect(late({ margin: 0 })).not.toBeNull();
  });
  it("starts at two minutes and stops past one score", () => {
    expect(late({ minutes: 2, seconds: 0 })).not.toBeNull();
    expect(late({ minutes: 2, seconds: 1 })).toBeNull();
    expect(late({ margin: -8 })).not.toBeNull();
    expect(late({ margin: -9 })).toBeNull();
    expect(late({ margin: 9 })).toBeNull();
    expect(late({ quarter: 2 })).toBeNull();
  });
});
