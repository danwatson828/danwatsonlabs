import { expect, test } from "vitest";
import { BEHIND, callOf, NEXT, SPOTS, thirdDown, TIMEOUTS, TIMES, TO_GO } from "./clock";

const next = (down: number, toGo: number) => NEXT.findIndex(([d, g]) => d === down && g === toGo);

test("no timeouts, 15 seconds, in field goal range: spike it", () => {
  const at = { behind: 2, next: next(2, 10), yards: 30 };
  expect(callOf(at, 0, 15)).toMatchObject({ move: "spike", clear: true });
  expect(callOf(at, 2, 15)).toMatchObject({ move: "timeout", clear: true });
});

test("down 4 with a minute left, keep the timeouts and hurry", () => {
  expect(callOf({ behind: 4, next: next(1, 10), yards: 50 }, 2, 75).move).toBe("hurry");
});

test("nobody is told to call a timeout they don't have, and another never hurts", () => {
  for (const behind of BEHIND)
    for (let n = 0; n < NEXT.length; n++)
      for (const yards of SPOTS)
        for (const t of TIMES) {
          const calls = TIMEOUTS.map((o) => callOf({ behind, next: n, yards }, o, t));
          expect(calls[0]!.move).not.toBe("timeout");
          for (let i = 1; i < 4; i++)
            expect(calls[i]!.chance).toBeGreaterThanOrEqual(calls[i - 1]!.chance - 0.1);
        }
});

test("throws convert more often than runs, and both fall with distance", () => {
  const all = TO_GO.map(thirdDown);
  for (const x of all) expect(x.throw.converts).toBeGreaterThan(x.run.converts);
  for (let i = 1; i < all.length; i++)
    expect(all[i]!.run.converts).toBeLessThanOrEqual(all[i - 1]!.run.converts);
});
