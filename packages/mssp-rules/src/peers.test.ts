// Percentile and target math for peer comparison (docs/prd/aco-explorer.md, "Peers and targets").
import { describe, expect, it } from "vitest";
import {
  percentileRange,
  percentileRank,
  quantile,
  rankOf,
  rateAtPercentile,
  shareWithChange,
} from "./peers";

describe("quantile", () => {
  it("interpolates between order statistics (Hyndman and Fan type 7)", () => {
    expect(quantile([4, 1, 3, 2], 0.25)).toBe(1.75);
    expect(quantile([1, 2, 3], 0.5)).toBe(2);
    expect(quantile([5], 0.9)).toBe(5);
  });
  it("needs at least one value and a share from 0 to 1", () => {
    expect(() => quantile([], 0.5)).toThrow(RangeError);
    expect(() => quantile([1], 1.5)).toThrow(RangeError);
  });
});

describe("percentileRank", () => {
  it("is the share of peers this ACO does better than, ties counting half", () => {
    expect(percentileRank(3, [1, 2, 3, 4], "higher")).toBe(62.5);
  });
  it("turns around when lower is better, so 100 is always best", () => {
    expect(percentileRank(1, [2, 3, 4, 5], "lower")).toBe(100);
    expect(percentileRank(9, [2, 3, 4, 5], "lower")).toBe(0);
  });
});

describe("rankOf", () => {
  it("counts the ACO itself, and ties share the better rank", () => {
    expect(rankOf(3, [1, 2, 3, 4], "higher")).toEqual({ rank: 2, of: 5 });
    expect(rankOf(1, [2, 3], "lower")).toEqual({ rank: 1, of: 3 });
  });
});

describe("rateAtPercentile", () => {
  const peers = [100, 200, 300, 400, 500];
  it("is the peer rate at that standing", () => {
    expect(rateAtPercentile(peers, 75, "higher")).toBe(400);
    expect(rateAtPercentile(peers, 75, "lower")).toBe(200);
  });
  it("never gets worse as the percentile rises", () => {
    for (let p = 1; p < 99; p++) {
      expect(rateAtPercentile(peers, p + 1, "lower")).toBeLessThanOrEqual(
        rateAtPercentile(peers, p, "lower"),
      );
    }
  });
});

describe("shareWithChange", () => {
  // 101 quantiles of yearly change: -0.5, -0.49, ... 0.5
  const q = Array.from({ length: 101 }, (_, i) => (i - 50) / 100);
  it("is the share of ACO-years that moved at least that far in that direction", () => {
    expect(shareWithChange(q, -0.4)).toBeCloseTo(0.1);
    expect(shareWithChange(q, 0.4)).toBeCloseTo(0.1);
  });
  it("is zero beyond anything seen, and everything for no change", () => {
    expect(shareWithChange(q, -0.9)).toBe(0);
    expect(shareWithChange(q, 0.9)).toBe(0);
    expect(shareWithChange(q, 0)).toBe(1);
  });
});

describe("percentileRange", () => {
  const peers = Array.from({ length: 100 }, (_, i) => 100 + i);

  it("is the percentile itself when there is no noise", () => {
    expect(percentileRange(150.5, peers, "lower", 0)).toEqual({ low: 49, high: 49 });
  });

  it("spans the rates within 1.28 standard errors, whichever way the measure runs", () => {
    // 150 x exp(+-0.128) is 131.97 to 170.49.
    const lower = percentileRange(150, peers, "lower", 0.1);
    expect(lower.low).toBeCloseTo(29);
    expect(lower.high).toBeCloseTo(68);
    const higher = percentileRange(150, peers, "higher", 0.1);
    expect(higher.low).toBeCloseTo(32);
    expect(higher.high).toBeCloseTo(71);
  });
});
