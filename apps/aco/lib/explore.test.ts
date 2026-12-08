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

describe("benchmark and risk measures", () => {
  // Pieces are dollars per person-year; Explore shows them as points of the target, like the
  // Benchmark tab (docs/methods/aco-savings-sources.md, Part 1).
  const f = {
    benchmark: 13_200,
    spending: 12_500,
    adjustment: 240,
    risk: 254,
    own: 206,
    rest: null,
    split: true,
    targetPerExpected: 1.1,
    spendPerExpected: 1.04,
    hccGrowth: 0.02,
    beyondDemog: 0.012,
  } as unknown as import("./sources").Figures;
  const of = (key: string, figures = f) =>
    EXPLORE_METRICS.find((m) => m.key === key)!.of({} as never, {} as never, figures);

  it("reads the pieces as points of the target", () => {
    expect(of("adjustment_points")).toBeCloseTo(240 / 13_200);
    expect(of("risk_points")).toBeCloseTo(254 / 13_200);
    // Own past includes risk change, so every ACO has one, split or not.
    expect(of("past_points")).toBeCloseTo(460 / 13_200);
    const two = { ...f, split: false, own: null, risk: null, rest: 460 };
    expect(of("past_points", two)).toBeCloseTo(460 / 13_200);
    expect(of("risk_points", two)).toBeNull();
  });

  it("reads money and thrift for the patients' risk", () => {
    expect(of("target_per_expected")).toBe(1.1);
    expect(of("spend_per_expected")).toBe(1.04);
    expect(of("hcc_growth")).toBe(0.02);
    expect(of("beyond_demog")).toBe(0.012);
  });

  it("is empty where the pipeline has no figures", () => {
    expect(of("target_per_expected", null as never)).toBeNull();
  });

  it("formats points and dollars per expected dollar", () => {
    expect(showExplore("points", 0.0348)).toBe("3.5");
    expect(showExplore("points", -0.021)).toBe("−2.1");
    expect(showExplore("perDollar", 1.104)).toBe("$1.10");
  });
});
