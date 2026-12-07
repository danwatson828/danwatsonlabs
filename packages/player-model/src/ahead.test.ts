import { describe, expect, it } from "vitest";
import type { AgingCurve } from "./aging";
import { projectAhead } from "./ahead";

// docs/prd/front-office-workflows.md, "value over time": later seasons apply the age curve one
// year at a time to the next-season projection, minutes held at the projected level.

const curve = (f: (age: number) => number): AgingCurve => ({ at: f, minAge: 19, maxAge: 38, n: 1 });

describe("projectAhead", () => {
  it("starts at the next-season projection", () => {
    const rows = projectAhead(
      { season: 2026, gameScore: 10, mpg: 36 },
      25,
      curve(() => 0),
      3,
    );
    expect(rows.map((r) => r.season)).toEqual([2026, 2027, 2028]);
    expect(rows.map((r) => r.gameScore)).toEqual([10, 10, 10]);
  });

  it("adds each year's age change, scaled to his minutes", () => {
    // Age 25 in the season before 2026, so 2026→2027 uses the curve at 26, then 27.
    const rows = projectAhead(
      { season: 2026, gameScore: 10, mpg: 18 },
      25,
      curve((a) => a - 26),
      3,
    );
    expect(rows.map((r) => r.gameScore)).toEqual([10, 10, 10.5]);
    expect(rows.map((r) => r.age)).toEqual([26, 27, 28]);
  });

  it("never goes below zero", () => {
    const rows = projectAhead(
      { season: 2026, gameScore: 1, mpg: 36 },
      35,
      curve(() => -2),
      3,
    );
    expect(rows.at(-1)!.gameScore).toBe(0);
  });

  it("without an age, holds the projection flat", () => {
    const rows = projectAhead(
      { season: 2026, gameScore: 7, mpg: 30 },
      undefined,
      curve(() => -1),
      2,
    );
    expect(rows.map((r) => [r.gameScore, r.age])).toEqual([
      [7, undefined],
      [7, undefined],
    ]);
  });
});
