// Plan: docs/prd/aco-pipeline-plan.md, levers 1–3. Risk cap: spec v14 section 3.2.4, steps 1–7.
import { describe, expect, it } from "vitest";
import { applyRiskCap, type RiskProfile } from "./risk";
import { runScenario, type GrossModel, type Levers, type ScenarioBaseline } from "./scenario";

const M = 1_000_000;

const base: ScenarioBaseline = {
  payment: {
    performanceYear: 2025,
    track: "ENHANCED",
    benchmark: 200 * M,
    expenditure: 190 * M,
    minimumSavingsRate: 0.02,
    quality: { standard: "met", score: 80 },
    assignedBeneficiaries: 15_000,
    lowRevenue: true,
    agreementStart: "2024-01-01",
  },
  personYears: 15_000,
  admissions: 250,
  snfStays: 40,
  edNotAdmitted: 420,
  inpatientSpend: 3_500,
  snfSpend: 680,
};

const flat = (n: number) => ({ esrd: n, dis: n, agdu: n, agnd: n });
const profile: RiskProfile = {
  rule: "demographic",
  hccBy3: flat(1),
  hccPy: flat(1),
  demogBy3: flat(1),
  demogPy: flat(1),
  weights: { esrd: 0.05, dis: 0.1, agdu: 0.05, agnd: 0.8 },
};
const ed = { estimate: 2.6, se: 1.27 };
const run = (levers: Levers, b: ScenarioBaseline = base) => runScenario(b, levers, { ed });

describe("utilization", () => {
  it("no change leaves net savings unchanged", () => {
    const r = run({});
    expect(r.net).toBe(r.baseline.netSavings);
    expect([r.low, r.high]).toEqual([r.net, r.net]);
  });

  it("values avoided admissions at the ACO's own unit cost, less the 25% offset", () => {
    // 10% of 250/1,000 × 15,000 = 375 stays; $3,500 / 0.25 = $14,000 each; 75% kept.
    const r = run({ admissions: -0.1 });
    expect(r.spendChange).toBeCloseTo(-375 * 14_000 * 0.75, 4);
    expect(r.scenario.gross).toBeCloseTo(10 * M + 375 * 14_000 * 0.75, 4);
  });

  it("does not offset increases: extra admissions cost their full amount", () => {
    expect(run({ admissions: 0.1 }).spendChange).toBeCloseTo(375 * 14_000, 4);
  });

  it("combines SNF stays and length of stay without counting a day twice", () => {
    // Spend is stays × days × daily cost, so 10% off each leaves 81%.
    const r = run({ snfStays: -0.1, snfLengthOfStay: -0.1 });
    expect(r.spendChange).toBeCloseTo(-0.19 * 680 * 15_000 * 0.75, 4);
  });

  it("keeps ED visits that end in admission out of the ED lever", () => {
    // 10% of 420 = 42 per 1,000 at $2.60 per person-year each.
    expect(run({ edVisits: -0.1 }).spendChange).toBeCloseTo(-42 * 2.6 * 15_000, 4);
  });

  it("fewer admissions never lower net savings", () => {
    let last = -Infinity;
    for (let cut = 0; cut <= 0.5; cut += 0.01) {
      const { net } = run({ admissions: -cut });
      expect(net).toBeGreaterThanOrEqual(last);
      last = net;
    }
  });

  it("crossing the MSR shares from the first dollar", () => {
    const near = { ...base, payment: { ...base.payment, expenditure: 197 * M } };
    const r = run({ admissions: -0.1 }, near);
    expect(r.baseline.netSavings).toBe(0);
    expect(r.net).toBeCloseTo(r.scenario.gross * 0.75 * 0.98, 4);
  });
});

describe("observed response", () => {
  const model = (admissions: number, sd = 0): GrossModel => ({
    coefficients: [admissions, 0, 0],
    covariance: [
      [sd * sd, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ],
  });
  const observe = (models: GrossModel[], levers: Levers = { admissions: -0.1 }) =>
    runScenario(base, levers, { ed, observed: models }).observed;

  it("puts the associated gross change through every payment rule", () => {
    // 25 fewer per 1,000 × $4 × 15,000 person-years = $1.5M gross, shared at 75% less 2%.
    expect(observe([model(-4)])!.net).toBeCloseTo(11.5 * M * 0.75 * 0.98, 2);
  });

  it("has no range when the model has no error, and a wider one with more error", () => {
    const none = observe([model(-4)])!;
    expect(none.low).toBeCloseTo(none.high, 4);
    const some = observe([model(-4, 1)])!;
    const more = observe([model(-4, 2)])!;
    expect(more.high - more.low).toBeGreaterThan(some.high - some.low);
    expect(some.low).toBeLessThan(some.net);
    expect(some.high).toBeGreaterThan(some.net);
  });

  it("spans the models given, so disagreement between them widens the range", () => {
    const r = observe([model(-4), model(-1)])!;
    expect(r.net).toBeCloseTo(observe([model(-4)])!.net, 4);
    expect(r.low).toBeCloseTo(observe([model(-1)])!.net, 2);
    expect(r.high).toBeCloseTo(observe([model(-4)])!.net, 2);
  });

  it("uses the covariance: offsetting errors cancel", () => {
    const tied = (c: number): GrossModel => ({
      coefficients: [-4, -4, 0],
      covariance: [
        [1, c, 0],
        [c, 1, 0],
        [0, 0, 0],
      ],
    });
    // Equal changes per 1,000 in both, so perfectly opposed errors leave no spread.
    const levers = { admissions: -0.04, snfStays: -0.25 };
    const spread = (c: number) => {
      const r = observe([tied(c)], levers)!;
      return r.high - r.low;
    };
    expect(spread(-1)).toBeLessThan(1);
    expect(spread(1)).toBeGreaterThan(spread(0));
  });

  it("keeps quality, risk and program cost in the observed figure", () => {
    const quality = { standard: "not_met", score: 80 } as const;
    expect(observe([model(-4)], { admissions: -0.1, quality, programCost: 5 })!.net).toBe(-5);
  });

  it("is absent when no lever it covers changed", () => {
    expect(observe([model(-4)], { snfLengthOfStay: -0.1 })).toBeNull();
    expect(run({ admissions: -0.1 }).observed).toBeNull();
  });
});

describe("quality", () => {
  it("a higher score above the standard adds nothing", () => {
    expect(run({ quality: { standard: "met", score: 95 } }).change).toBe(0);
  });

  it("falling to neither standard loses the whole payment", () => {
    expect(run({ quality: { standard: "not_met", score: 80 } }).net).toBe(0);
  });
});

describe("risk cap", () => {
  it("leaves every type alone below demographic growth plus 3 points", () => {
    const hccPy = { esrd: 1, dis: 1, agdu: 1.2, agnd: 1 };
    expect(applyRiskCap({ ...profile, hccPy }).capped).toBe(false);
    expect(applyRiskCap({ ...profile, hccPy }).ratios.agdu).toBeCloseTo(1.2, 10);
  });

  it("caps at the boundary: at exactly 3 points the cap applies", () => {
    const r = applyRiskCap({ ...profile, hccPy: flat(1.03) });
    expect(r.subject).toBe(true);
    expect(r.aggregate).toBeCloseTo(1.03, 10);
  });

  it("caps only the types above it", () => {
    const r = applyRiskCap({ ...profile, hccPy: { esrd: 0.9, dis: 1.01, agdu: 1, agnd: 1.1 } });
    expect(r.ratios.agnd).toBeCloseTo(1.03, 10);
    expect(r.ratios.esrd).toBeCloseTo(0.9, 10);
  });

  it("demographic growth raises the cap", () => {
    expect(applyRiskCap({ ...profile, demogPy: flat(1.02) }).limit.agnd).toBeCloseTo(1.05, 10);
  });
});

describe("risk coding", () => {
  const withRisk = { ...base, risk: profile };

  it("raises the benchmark and not spend", () => {
    const r = run({ riskScore: 0.01 }, withRisk);
    expect(r.spendChange).toBe(0);
    expect(r.benchmarkChange).toBeCloseTo(0.01 * 200 * M, 2);
  });

  it("stops at the cap", () => {
    const r = run({ riskScore: 0.1 }, withRisk);
    expect(r.benchmarkChange).toBeCloseTo(0.03 * 200 * M, 2);
    expect(r.riskCapped).toBe(true);
  });

  it("stops at 3 percent for each type on a 2019–23 agreement, with no demographic scores", () => {
    const pathways: RiskProfile = {
      rule: "pathways",
      hccBy3: flat(1),
      hccPy: { ...flat(1), agnd: 1.02 },
      weights: { esrd: 0, dis: 0, agdu: 0.2, agnd: 0.8 },
    };
    const b = {
      ...base,
      payment: { ...base.payment, agreementStart: "2022-01-01" },
      risk: pathways,
    };
    // agnd can add 1 point before 1.03, agdu all 3: 0.8 × 0.01 + 0.2 × 0.03 over 1.016.
    const most = (0.8 * 1.03 + 0.2 * 1.03) / (0.8 * 1.02 + 0.2 * 1) - 1;
    expect(run({ riskScore: 0.1 }, b).benchmarkChange).toBeCloseTo(most * 200 * M, 2);
    expect(run({ riskScore: 0.03 }, b).benchmarkChange).toBeCloseTo(most * 200 * M, 2);
  });

  it("is refused when the cap inputs aren't published", () => {
    expect(() => run({ riskScore: 0.01 })).toThrow(/risk/);
  });
});

describe("combining levers", () => {
  it("recomputes all levers together, so a payment limit binds once", () => {
    const r = run(
      { admissions: -0.5, riskScore: 0.03, snfStays: -0.9 },
      { ...base, risk: profile },
    );
    expect(r.net).toBeLessThanOrEqual(0.2 * r.scenarioBenchmark + 0.01);
  });

  it("steps sum to the total change", () => {
    const r = run(
      { admissions: -0.1, quality: { standard: "alternative", score: 60 }, riskScore: 0.02 },
      { ...base, risk: profile },
    );
    expect(r.steps.map((s) => s.lever)).toEqual(["utilization", "quality", "risk"]);
    expect(r.steps.reduce((t, s) => t + s.change, 0)).toBeCloseTo(r.change, 4);
  });

  it("subtracts program cost after every rule", () => {
    expect(run({ programCost: 100_000 }).change).toBeCloseTo(-100_000, 4);
  });

  it("gives the same range every time, with the estimate inside it", () => {
    const a = run({ admissions: -0.1, edVisits: -0.1 });
    expect(run({ admissions: -0.1, edVisits: -0.1 })).toEqual(a);
    expect(a.low).toBeLessThan(a.net);
    expect(a.high).toBeGreaterThan(a.net);
  });

  it.each([{ admissions: -1.5 }, { programCost: -1 }, { edVisits: NaN }])(
    "rejects %o",
    (levers) => {
      expect(() => run(levers)).toThrow(RangeError);
    },
  );
});
