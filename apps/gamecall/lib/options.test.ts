import { expect, it } from "vitest";
import { shares } from "./options";

it("rounds a split so it adds to 100", () => {
  // Each rounded alone gives 2 + 61 + 38 = 101.
  expect(shares([0.016, 0.607, 0.377])).toEqual([1, 61, 38]);
  expect(shares([1 / 3, 1 / 3, 1 / 3]).reduce((a, b) => a + b)).toBe(100);
  expect(shares([1])).toEqual([100]);
});
