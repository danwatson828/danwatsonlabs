// Where an ACO's savings come from: docs/methods/aco-savings-sources.md. The risk ratio check
// ties the pipeline's rebuild to packages/mssp-rules (spec v14 section 3.2.4).
import { applyRiskCap } from "@dwl/mssp-rules";
import { describe, expect, it, vi } from "vitest";
import sources from "../../../data/aco/savings_sources.json";
import {
  adjustmentKind,
  figuresAt,
  ledgerOf,
  piecesOf,
  pointsOf,
  rateOf,
  signedPoints,
  sourcesHeadline,
  twoPlaces,
  yearsRead,
  type Figures,
  type SourcesTable,
} from "./sources";

vi.mock("server-only", () => ({}));

describe("number formats", () => {
  it("never shows a signed zero", () => {
    expect(signedPoints(0.0234)).toBe("+2.3");
    expect(signedPoints(-0.004)).toBe("−0.4");
    expect(signedPoints(-0.0003)).toBe("0.0");
    expect(twoPlaces(-0.004)).toBe("0.00");
    expect(twoPlaces(-0.41)).toBe("−0.41");
  });
});

const base: Figures = {
  benchmark: 13_200,
  spending: 12_500,
  historical: 11_000,
  adjustmentRaw: 200,
  update: 1.2,
  ratio: 1.02,
  trend: 1.2 / 1.02,
  headroom: 0.01,
  adjustment: 240,
  risk: 10_800 * 1.2 * (1 - 1 / 1.02),
  own: (10_800 * 1.2) / 1.02 - 12_500,
  rest: null,
  hccBy3: 1,
  hccPy: 1.02,
  hccGrowth: 0.02,
  demogGrowth: null,
  beyondDemog: null,
  expectedCost: 12_000,
  targetPerExpected: 1.1,
  spendPerExpected: 12_500 / 12_000,
  split: true,
  capped: false,
  rule: "pathways",
};

describe("pieces", () => {
  it("sum to the savings rate in points", () => {
    const sum = piecesOf(base).reduce((t, k) => t + pointsOf(base, k)!, 0);
    expect(sum).toBeCloseTo(rateOf(base), 10);
  });

  it("are two where the risk split didn't pass, and none without an adjustment", () => {
    const two = { ...base, split: false, risk: null, own: null, rest: 460 };
    expect(piecesOf(two)).toEqual(["rest", "adjustment"]);
    expect(piecesOf({ ...two, adjustment: null })).toEqual([]);
  });

  it("build the target back in CMS's order", () => {
    const l = ledgerOf(base)!;
    expect(l.ownPast + l.risk! + l.adjustment).toBeCloseTo(l.target, 6);
    expect(l.target - l.spending).toBeCloseTo(700, 6);
  });
});

describe("adjustmentKind", () => {
  it("is regional before 2024, and FinalAdjCat after (dictionary page 9)", () => {
    expect(adjustmentKind(null, 2023)).toBe("regional");
    expect(adjustmentKind("prior_savings", 2025)).toBe("prior_savings");
    expect(adjustmentKind(undefined, 2024)).toBeNull();
  });
});

describe("sourcesHeadline", () => {
  it("leads with the rate, then the piece that did most, then the money", () => {
    const s = sourcesHeadline({
      rate: 0.267,
      ratePercentile: 99.4,
      group: "ACOs",
      pieces: [
        { key: "own", label: "Spending against its own past", value: 0.329, typical: 0.045 },
        { key: "adjustment", label: "Regional adjustment", value: -0.021, typical: 0.015 },
        { key: "risk", label: "Change in risk scores", value: -0.042, typical: 0 },
      ],
      targetPercentile: 100,
      spendPercentile: 99,
    });
    expect(s).toBe(
      "It saved 26.7% of its target, more than 99% of ACOs. Most of it is spending against its own past: 32.9 points (typical: 4.5); change in risk scores took 4.2 points, and regional adjustment took 2.1 points. For how sick its patients are, its target is the highest among ACOs, and its spending is higher than 99% of them.",
    );
  });

  it("words a loss and a lean spender", () => {
    const s = sourcesHeadline({
      rate: -0.031,
      ratePercentile: 6,
      group: "ACOs on a similar contract",
      pieces: [{ key: "rest", label: "Its own past and risk change", value: -0.05, typical: 0.03 }],
      targetPercentile: 50,
      spendPercentile: 10,
    });
    expect(s).toContain("It spent 3.1% more than its target; 6% of ACOs on a similar contract");
    expect(s).toContain("The biggest drag is its own past and risk change: −5.0 points");
    expect(s).toContain(
      "its spending is lower than 90% of ACOs on a similar contract, on a target that's about typical",
    );
  });
});

describe("the pipeline's risk ratio", () => {
  it("matches mssp-rules' cap for every PY2024-25 ACO with all four types published", async () => {
    const { acosIn } = await import("./data");
    const { riskProfile } = await import("./baseline");
    let checked = 0;
    for (const year of [2024, 2025] as const) {
      const t = (sources.years as unknown as Record<string, SourcesTable>)[String(year)]!;
      const at = new Map(t.aco_id.map((id, i) => [id, i]));
      for (const r of acosIn(year)) {
        const i = at.get(r.aco_id);
        const p = riskProfile(r);
        if (i === undefined || !p || t.ratio[i] == null) continue;
        const f = figuresAt(t, i)!;
        expect(applyRiskCap(p).aggregate).toBeCloseTo(f.ratio!, 4);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(400);
    // Loading every ACO's data takes ~5 s on a busy CI runner: past Vitest's default limit.
  }, 30_000);
});

describe("year over year for one ACO (Part 4)", () => {
  const year = (y: number, over: Partial<Parameters<typeof yearsRead>[0][number]> = {}) => ({
    year: y,
    ratePercentile: 80,
    start: "2022-01-01",
    renewed: y === 2022 ? null : false,
    past: 0.05,
    adjustment: 0.01,
    ...over,
  });

  it("counts top-quarter years and says when one agreement covers them all", () => {
    const s = yearsRead([year(2022), year(2023, { ratePercentile: 40 }), year(2024)], {});
    expect(s).toBe(
      "It was in the top quarter of savings rates in 2 of its 3 years. One agreement, started January 2022, covers every year shown, so its target is built on the same base years throughout.",
    );
  });

  it("shows what renewing did to its pieces, beside the program's median", () => {
    const s = yearsRead(
      [
        year(2023),
        year(2024),
        year(2025, { start: "2025-01-01", renewed: true, past: 0.012, adjustment: 0.034 }),
      ],
      { 2025: { n: 172, past: -0.0267, adjustment: 0.0129 } },
    );
    expect(s).toBe(
      "It was in the top quarter of savings rates in all 3 of its years. It started a new agreement in 2025: its savings against its own past went from +5.0 to +1.2 points, and its adjustment from +1.0 to +3.4. Across the 172 ACOs that renewed that year, the median changes were −2.7 and +1.3.",
    );
  });

  it("reads the latest renewal whichever order the years come in", () => {
    const years = [
      year(2022),
      year(2023, { start: "2023-01-01", renewed: true }),
      year(2024, { start: "2023-01-01" }),
      year(2025, { start: "2025-01-01", renewed: true, past: 0.02 }),
    ];
    for (const order of [years, [...years].reverse()])
      expect(yearsRead(order, {})).toContain(
        "It started a new agreement in 2025: its savings against its own past went from +5.0 to +2.0 points",
      );
  });

  it("says so when it never made the top quarter", () => {
    const s = yearsRead(
      [year(2024, { ratePercentile: 10 }), year(2025, { ratePercentile: 74.9 })],
      {},
    );
    expect(
      s.startsWith("It wasn't in the top quarter of savings rates in either of its 2 years."),
    ).toBe(true);
  });
});
