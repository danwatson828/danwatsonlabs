import { describe, expect, it } from "vitest";
import { fitMarketValue } from "./market";

// docs/prd/front-office-workflows.md: market value is the salary a level of production draws in
// this league, now. Method: replacement level is what minimum-level players produce (paid no more
// than the top of the minimum scale, Art. II §6). Above it, salary rises in a straight line from
// (replacement, their median salary), fitted by least squares on everyone paid more. ADR-006 sets
// Game Score per game as the production measure.

const MIN = 1_300_000;
const MAX = 60_000_000;
const opts = { minimumSalary: MIN, minimumCeiling: MIN * 1.1, maximumSalary: MAX };

/** Minimum-salary players at Game Score 4–6, and a market paying $3M per point above 5. */
const minGuys = [4, 5, 5, 6].map((g) => ({ gameScore: g, salary: MIN }));
const paid = [8, 10, 14, 20].map((g) => ({ gameScore: g, salary: MIN + 3_000_000 * (g - 5) }));

describe("fitMarketValue", () => {
  it("sets replacement level at the median Game Score of minimum-salary players", () => {
    expect(fitMarketValue([...minGuys, ...paid], opts).replacement).toBe(5);
  });

  it("recovers the dollars per point a clean market pays", () => {
    const m = fitMarketValue([...minGuys, ...paid], opts);
    expect(m.dollarsPerPoint).toBeCloseTo(3_000_000, -2);
    expect(m.at(12)).toBeCloseTo(MIN + 21_000_000, -2);
  });

  it("pays the minimum at or below replacement level", () => {
    const m = fitMarketValue([...minGuys, ...paid], opts);
    expect(m.at(5)).toBe(MIN);
    expect(m.at(1)).toBe(MIN);
  });

  it("never values anyone above the max salary", () => {
    const m = fitMarketValue([...minGuys, ...paid], opts);
    expect(m.at(40)).toBe(MAX);
  });

  it("counts anyone paid up to the ceiling as minimum-level, and starts the line at their median pay", () => {
    const vets = [4, 5, 5, 6].map((g, i) => ({ gameScore: g, salary: [MIN, MIN, 3e6, 3e6][i]! }));
    const m = fitMarketValue([...vets, ...paid], { ...opts, minimumCeiling: 3e6 });
    expect(m.replacement).toBe(5);
    expect(m.floor).toBe(2_150_000);
    expect(m.at(4)).toBe(2_150_000);
  });

  it("without enough minimum players, uses the 20th percentile of everyone", () => {
    const m = fitMarketValue(paid, opts);
    expect(m.replacement).toBeCloseTo(9.2); // 20th pct of 8, 10, 14, 20
  });

  it("reports the fit's sample sizes", () => {
    const m = fitMarketValue([...minGuys, ...paid], opts);
    expect(m.n).toBe(8);
    expect(m.nMinimum).toBe(4);
  });
});
