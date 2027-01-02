import { describe, expect, test } from "vitest";
import { afterThird, stopPlan } from "./clock";

// Clock rules: NFL rulebook, Rule 4. The 5, 44 and 9 seconds are measured: nfl-clock-v0.md.
describe("three runs and a punt", () => {
  test("no timeouts after the warning: two full play clocks and a punt come off", () => {
    expect(stopPlan(120, 1, 0)).toEqual({ left: 0, after: [] });
    expect(stopPlan(150, 2, 0).left).toBe(120 - 44 - 9);
  });

  test("three timeouts stop every play", () => {
    expect(stopPlan(110, 1, 3)).toEqual({ left: 110 - 15 - 9, after: [1, 2, 3] });
  });

  test("the two-minute warning stops the clock for free, so the timeout is saved for later", () => {
    // 2:06, 3rd down: the run ends at 2:01 and the warning comes before the punt.
    expect(stopPlan(126, 3, 1)).toEqual({ left: 111, after: [] });
  });

  test("an equal plan uses the timeout sooner", () => {
    expect(stopPlan(110, 1, 1).after).toEqual([1]);
  });

  test("another timeout never costs 10 seconds", () => {
    for (let t = 30; t <= 240; t += 1)
      for (const down of [1, 2, 3] as const)
        for (let n = 0; n < 3; n++)
          expect(stopPlan(t, down, n + 1).left).toBeGreaterThan(stopPlan(t, down, n).left - 10);
  });
});

describe("third down with a lead", () => {
  test("an incomplete throw saves a team with no timeouts a play clock", () => {
    expect(afterThird(100, 0)).toEqual({
      run: 100 - 44 - 9,
      incomplete: 100 - 5 - 9,
      costs: false,
    });
  });

  test("a run costs a team that has one its timeout instead", () => {
    expect(afterThird(100, 2)).toEqual({ run: 86, incomplete: 86, costs: true });
  });

  test("just before the warning the run costs them nothing", () => {
    expect(afterThird(126, 0)).toEqual({ run: 111, incomplete: 112, costs: false });
  });
});
