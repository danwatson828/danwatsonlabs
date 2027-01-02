import { expect, test } from "vitest";
import { cellOf, SPOTS, THEIR_TIMEOUTS, TIMES } from "./no-score";

test("the Chiefs were right to kneel at the 2 in Super Bowl LVII", () => {
  // Tied, 2nd and goal, 1:36 left, the Eagles out of timeouts.
  expect(cellOf({ behind: 0, down: 2, yards: 2 }, 0, 95).call).toBe("wait");
});

test("with plenty of time and three timeouts on the other side, third down is for scoring", () => {
  expect(cellOf({ behind: 2, down: 3, yards: 5 }, 3, 105).call).toBe("score");
});

test("every box has sensible chances, and more timeouts for them never help", () => {
  for (const behind of [0, 1, 2] as const)
    for (const down of [1, 2, 3] as const)
      for (const yards of SPOTS)
        for (const t of TIMES) {
          const cells = THEIR_TIMEOUTS.map((o) => cellOf({ behind, down, yards }, o, t));
          for (const c of cells) {
            expect(c.wait).toBeGreaterThan(30);
            expect(Math.max(c.wait, c.score)).toBeLessThanOrEqual(100);
          }
          for (let i = 1; i < cells.length; i++) {
            expect(cells[i]!.wait).toBeLessThanOrEqual(cells[i - 1]!.wait + 0.2);
            expect(cells[i]!.score).toBeLessThanOrEqual(cells[i - 1]!.score + 0.2);
          }
        }
});
