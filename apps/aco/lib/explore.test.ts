import { describe, expect, it } from "vitest";
import {
  EXPLORE_METRICS,
  quantile,
  ranks,
  showExplore,
  spearman,
  strength,
  ticks,
} from "./explore";

describe("ranks", () => {
  it("gives ties the mean of the ranks they span", () => {
    expect(ranks([10, 20, 20, 5])).toEqual([2, 3.5, 3.5, 1]);
  });
});

describe("spearman", () => {
  it("is 1 for any increasing relationship, not just a straight line", () => {
    const x = [1, 2, 3, 4, 5];
    expect(
      spearman(
        x,
        x.map((v) => v ** 3),
      ),
    ).toBeCloseTo(1);
  });
  it("is −1 for any decreasing one", () => {
    expect(spearman([1, 2, 3, 4], [9, 4, 1, 0])).toBeCloseTo(-1);
  });
  it("is not moved much by one extreme value", () => {
    const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const y = [...x];
    y[9] = 10_000;
    expect(spearman(x, y)).toBeCloseTo(1);
  });
  it("has no answer when one side never varies", () => {
    expect(spearman([1, 2, 3], [4, 4, 4])).toBeNull();
  });
});

describe("strength", () => {
  it("names size and direction in plain words", () => {
    expect(strength(0.05)).toBe("No clear link");
    expect(strength(-0.2)).toBe("A weak negative link");
    expect(strength(0.45)).toBe("A moderate positive link");
    expect(strength(-0.7)).toBe("A strong negative link");
  });
});

describe("quantile", () => {
  it("interpolates between neighbours", () => {
    expect(quantile([0, 10, 20, 30], 0.5)).toBe(15);
    expect(quantile([0, 10, 20, 30], 0)).toBe(0);
    expect(quantile([0, 10, 20, 30], 1)).toBe(30);
  });
});

describe("ticks", () => {
  it("lands on round numbers inside the range", () => {
    expect(ticks(0, 100)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(ticks(0.013, 0.087, 4)).toEqual([0.02, 0.04, 0.06, 0.08]);
  });
});

describe("the metric list", () => {
  it("has one entry per key, each naming its CMS source", () => {
    const keys = EXPLORE_METRICS.map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const m of EXPLORE_METRICS) expect(m.field.length).toBeGreaterThan(0);
  });
  it("shows a savings rate stored as a fraction as a percent", () => {
    expect(showExplore("fraction", 0.048)).toBe("4.8%");
    expect(showExplore("fraction", -0.012)).toBe("−1.2%");
    expect(showExplore("dollars", 13139.4)).toBe("$13,139");
  });
});
