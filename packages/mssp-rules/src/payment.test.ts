// Sources: CMS MSSP methodology spec v14, section 4.3 (worked examples, PDF pp. 69–82);
// 42 CFR 425.605 and 425.610 (read via law.cornell.edu, 2026-12-02).
import { describe, expect, it } from "vitest";
import { calculatePayment } from "./payment";
import type { PaymentInput } from "./types";

const M = 1_000_000;

function input(over: Partial<PaymentInput> = {}): PaymentInput {
  return {
    performanceYear: 2025,
    track: "BASIC_A",
    benchmark: 500 * M,
    expenditure: 489 * M,
    minimumSavingsRate: 0.02,
    quality: { standard: "met", score: 80 },
    assignedBeneficiaries: 60_000,
    lowRevenue: false,
    agreementStart: "2024-01-01",
    ...over,
  };
}

const enhancedLoss = (over: Partial<PaymentInput> = {}) =>
  input({
    track: "ENHANCED",
    benchmark: 130 * M,
    expenditure: 132.6 * M,
    minimumSavingsRate: 0.01,
    ...over,
  });

const pay = (over: Partial<PaymentInput> = {}) => calculatePayment(input(over));

describe("spec v14 section 4.3 worked examples", () => {
  it("BASIC A, alternative standard, score 45: $1,940,400 before advance recoupment", () => {
    const r = pay({ quality: { standard: "alternative", score: 45 } });
    expect(r.rate).toBeCloseTo(0.18, 10);
    expect(r.shared).toBeCloseTo(1_980_000, 2);
    expect(r.sequestration).toBeCloseTo(39_600, 2);
    expect(r.netSavings).toBeCloseTo(1_940_400, 2);
  });

  it("BASIC E, alternative standard, score 40, reduced sharing: $686,000", () => {
    const r = pay({
      track: "BASIC_E",
      expenditure: 493 * M,
      quality: { standard: "alternative", score: 40 },
      lowRevenue: true,
    });
    expect(r.reducedSharing).toBe(true);
    expect(r.netSavings).toBeCloseTo(686_000, 2);
  });

  it("ENHANCED loss, neither standard met, 15% × 90% disaster share: owes $1,686,750", () => {
    const r = calculatePayment(
      enhancedLoss({ quality: { standard: "not_met", score: 0 }, disasterShare: 0.15 * 0.9 }),
    );
    expect(r.rate).toBe(0.75);
    expect(r.disasterRelief).toBeCloseTo(263_250, 2);
    expect(r.netSavings).toBeCloseTo(-1_686_750, 2);
  });

  it("ENHANCED loss, alternative standard, score 45: rate 66.25%, $1,722,500", () => {
    const r = calculatePayment(enhancedLoss({ quality: { standard: "alternative", score: 45 } }));
    expect(r.rate).toBeCloseTo(0.6625, 10);
    expect(r.netSavings).toBeCloseTo(-1_722_500, 2);
  });

  it("BASIC E loss limit uses 8% of revenue when below 4% of benchmark: $1,090,479", () => {
    const r = pay({
      track: "BASIC_E",
      benchmark: 93_411_313,
      expenditure: 103_411_313,
      participantRevenue: 13_630_983,
    });
    expect(r.netSavings).toBeCloseTo(-1_090_478.64, 1);
    expect(r.rule).toBe("loss_limit");
    expect(r.lossLimitBasis).toBe("complete");
  });
});

describe("savings rules", () => {
  it.each([
    ["BASIC_A", 0.4],
    ["BASIC_B", 0.4],
    ["BASIC_C", 0.5],
    ["BASIC_D", 0.5],
    ["BASIC_E", 0.5],
    ["ENHANCED", 0.75],
  ] as const)("maximum rate for %s is %d (425.605(d)(1), 425.610(d))", (track, rate) => {
    expect(pay({ track }).rate).toBe(rate);
  });

  it("shares from the first dollar when savings exactly equal the MSR (425.605(d)(1))", () => {
    const r = pay({ expenditure: 490 * M });
    expect(r.outcome).toBe("earned");
    expect(r.shared).toBeCloseTo(4 * M, 2);
  });

  it("pays nothing just below the MSR without reduced-sharing eligibility", () => {
    const r = pay({ expenditure: 490 * M + 1 });
    expect(r).toMatchObject({ outcome: "none", netSavings: 0, rule: "below_minimum_savings_rate" });
  });

  it.each([
    ["high revenue", { lowRevenue: false }],
    ["fewer than 5,000 beneficiaries", { assignedBeneficiaries: 4_999 }],
    ["agreement began before 2024", { agreementStart: "2023-01-01" }],
    ["ENHANCED track", { track: "ENHANCED" as const }],
    ["before PY2024", { performanceYear: 2023 as const }],
  ])("no reduced sharing: %s (425.605(h)(1))", (_, over) => {
    expect(pay({ expenditure: 495 * M, lowRevenue: true, ...over }).netSavings).toBe(0);
  });

  it("allows reduced sharing at exactly 5,000 beneficiaries (425.605(h)(1)(iii))", () => {
    const r = pay({ expenditure: 495 * M, lowRevenue: true, assignedBeneficiaries: 5_000 });
    expect(r).toMatchObject({ reducedSharing: true, rate: 0.2 });
  });

  it("pays nothing when neither quality standard is met (425.605(c)(2)(ii))", () => {
    const r = pay({ quality: { standard: "not_met", score: 60 } });
    expect(r).toMatchObject({ netSavings: 0, rule: "quality_not_met" });
  });

  it("quality is a threshold: a higher score above the standard adds nothing", () => {
    const at = (score: number) => pay({ quality: { standard: "met", score } }).netSavings;
    expect(at(95)).toBe(at(70));
  });

  it("applies sequestration before the 10% payment limit (spec step 8, 425.605(d)(1))", () => {
    const r = pay({ track: "BASIC_E", expenditure: 390 * M });
    expect(r.shared).toBeCloseTo(55 * M, 2);
    expect(r.sequestration).toBeCloseTo(1.1 * M, 2);
    expect(r.netSavings).toBeCloseTo(50 * M, 2);
    expect(r.limited).toBeCloseTo(3.9 * M, 2);
    expect(r.rule).toBe("payment_limit");
  });

  it("limits ENHANCED at 20% of benchmark (425.610(e)(2))", () => {
    expect(pay({ track: "ENHANCED", expenditure: 300 * M }).netSavings).toBeCloseTo(100 * M, 2);
  });

  it("rejects the alternative standard in PY2022, when it did not exist", () => {
    expect(() =>
      pay({ performanceYear: 2022, quality: { standard: "alternative", score: 50 } }),
    ).toThrow(/PY2023/);
  });
});

describe("loss rules", () => {
  it.each(["BASIC_A", "BASIC_B"] as const)("%s never owes", (track) => {
    expect(pay({ track, expenditure: 600 * M })).toMatchObject({
      netSavings: 0,
      rule: "one_sided_no_losses",
    });
  });

  it("owes when the loss exactly equals the MLR, and not a dollar less (425.610(b)(3))", () => {
    expect(calculatePayment(enhancedLoss({ expenditure: 131.3 * M })).outcome).toBe("owed");
    expect(calculatePayment(enhancedLoss({ expenditure: 131.3 * M - 1 }))).toMatchObject({
      outcome: "none",
      rule: "within_minimum_loss_rate",
    });
  });

  it("floors the ENHANCED loss rate at 40% and caps it at 75% (425.610(f))", () => {
    const rate = (score: number) =>
      calculatePayment(enhancedLoss({ quality: { standard: "met", score } })).rate;
    expect(rate(100)).toBe(0.4);
    expect(rate(0)).toBe(0.75);
  });

  it.each([
    ["BASIC_C", 1],
    ["BASIC_D", 2],
    ["BASIC_E", 4],
  ] as const)("%s losses stop at %d%% of benchmark (425.605(d)(1)(iii)–(v))", (track, pct) => {
    const r = pay({ track, expenditure: 600 * M });
    expect(r.netSavings).toBeCloseTo(-5 * M * pct, 2);
    expect(r.lossLimitBasis).toBe("benchmark_only");
  });

  it.each([
    ["BASIC_C", 0.02],
    ["BASIC_D", 0.04],
    ["BASIC_E", 0.08],
  ] as const)("%s uses %d of revenue when that is lower", (track, share) => {
    const r = pay({ track, expenditure: 600 * M, participantRevenue: 10 * M });
    expect(r.netSavings).toBeCloseTo(-10 * M * share, 2);
  });

  it("limits ENHANCED losses at 15% of benchmark (425.610(g))", () => {
    expect(pay({ track: "ENHANCED", expenditure: 800 * M }).netSavings).toBeCloseTo(-75 * M, 2);
  });

  it("applies disaster relief after the limit (425.610(i))", () => {
    const r = pay({ track: "ENHANCED", expenditure: 800 * M, disasterShare: 0.5 });
    expect(r.netSavings).toBeCloseTo(-37.5 * M, 2);
  });

  it("does not sequester losses", () => {
    expect(calculatePayment(enhancedLoss()).sequestration).toBe(0);
  });
});

describe("guardrail (spec v14 section 4.3 step 5, 425.652(b)(5))", () => {
  it("shares no savings when the gain exists only under the two-way benchmark", () => {
    expect(pay({ track: "ENHANCED", guardrail: true })).toMatchObject({
      netSavings: 0,
      rule: "guardrail_no_savings",
    });
  });

  it("leaves losses under the two-way benchmark unchanged", () => {
    expect(calculatePayment(enhancedLoss({ guardrail: true })).netSavings).toBe(
      calculatePayment(enhancedLoss()).netSavings,
    );
  });
});

describe("invariants", () => {
  it.each([0, NaN, -1])("rejects benchmark %d", (benchmark) => {
    expect(() => pay({ benchmark })).toThrow();
  });

  it("gross always splits into the ACO's share and Medicare's", () => {
    for (let spend = 300; spend <= 700; spend += 10) {
      const r = pay({ track: "ENHANCED", expenditure: spend * M });
      expect(r.netSavings + r.medicareNet).toBeCloseTo(r.gross, 2);
    }
  });

  it("lower spending never lowers net savings", () => {
    for (const track of ["BASIC_A", "BASIC_C", "BASIC_E", "ENHANCED"] as const) {
      let last = Infinity;
      for (let spend = 300; spend <= 700; spend += 1) {
        const now = pay({ track, expenditure: spend * M, lowRevenue: true }).netSavings;
        expect(now).toBeLessThanOrEqual(last);
        last = now;
      }
    }
  });
});
