import { expect, test } from "vitest";
import { calibration, coaching, reading, recheck, TARGETS, verdicts, worstGap } from "./model";

test("groups are pooled by how many plays each holds, and era splits aren't counted twice", () => {
  const groups = calibration([
    { group: "kickoffs", calibration: [[10, 20, 1]] },
    { group: "down 1", calibration: [[20, 24, 3]] },
    { group: "downs 2 and 3, 1999 to 2005", calibration: [[90, 0, 50]] },
  ]);
  expect(groups).toEqual([{ said: 17.5, won: 23, plays: 4 }]);
  expect(worstGap(groups)).toBe(5.5);
});

test("the published results cover ten groups and give every target a verdict", () => {
  expect(calibration()).toHaveLength(10);
  expect(Object.values(verdicts).every((v) => v === "Met" || v === "Missed")).toBe(true);
});

test("a change only counts when its whole range is on one side of zero", () => {
  expect(reading({ low: -0.2, high: 0.1 })).toBe("No clear gain");
  expect(reading({ low: 0.1, high: 0.2 })).toBe("Worse");
  expect(reading({ low: -0.2, high: -0.1 })).toBe("Better");
});

test("what the page says about coach scores is what the checks found", () => {
  expect(coaching.holdsAt.depends).toBe(false);
  expect(coaching.breaksAt.depends).toBe(true);
  expect(coaching.repeats.rest.high).toBeLessThan(coaching.repeats.over.low);
  expect(coaching.unusual.selection_shows).toBe(true);
});

test("the ranges target follows the second test, and needs both kinds of range", () => {
  const { gaps_held, wins_held } = recheck.results.all;
  const met = Math.min(gaps_held.held, wins_held.held) >= TARGETS.ranges;
  expect(verdicts.ranges).toBe(met ? "Met" : "Missed");
  expect(recheck.target).toBe(TARGETS.ranges);
});
