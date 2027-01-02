import { describe, expect, it } from "vitest";
import { calculatePayment, newAgreementShift, priceAgreement, type PaymentInput } from "./index";

const B = 100_000_000;
const pay = (p: Partial<PaymentInput>) =>
  calculatePayment({
    performanceYear: 2028,
    track: "BASIC_E",
    benchmark: B,
    expenditure: 95_000_000,
    minimumSavingsRate: 0,
    quality: { standard: "met", score: 80 },
    assignedBeneficiaries: 10_000,
    lowRevenue: false,
    agreementStart: "2028-01-01",
    ...p,
  });

describe("2027 terms (CMS-1848-F fact sheet, Shared Savings Program, November 4, 2026)", () => {
  it("pays BASIC Level E 60% in agreements starting January 1, 2027 or later", () => {
    expect(pay({}).rate).toBe(0.6);
    expect(pay({ agreementStart: "2027-01-01" }).rate).toBe(0.6);
  });
  it("keeps 50% in agreements that started before, whatever the year", () => {
    expect(pay({ agreementStart: "2026-01-01" }).rate).toBe(0.5);
  });
  it("leaves Level E's 30% loss rate and ENHANCED's 75% share alone", () => {
    expect(pay({ expenditure: 105_000_000 }).netSavings).toBe(-1_500_000);
    expect(pay({ track: "ENHANCED" }).rate).toBe(0.75);
  });
});

describe("priceAgreement", () => {
  const terms = {
    track: "BASIC_E",
    agreementStart: "2028-01-01",
    minimumSavingsRate: 0,
  } as const;
  const aco = {
    performanceYear: 2028,
    benchmark: B,
    quality: { standard: "met", score: 80 },
    assignedBeneficiaries: 10_000,
    lowRevenue: false,
  } as const;
  // Ten equally likely years: one 10% over target, nine 5% under.
  const rates = [-0.1, ...Array<number>(9).fill(0.05)];

  it("averages the payment over every year, and finds the bad one", () => {
    const r = priceAgreement(aco, terms, rates);
    const good = 5_000_000 * 0.6 * 0.98; // 425.605(d), less 2% sequestration
    const bad = -3_000_000; // 30% of $10M, under the 4% cap
    expect(r.expected).toBeCloseTo((9 * good + bad) / 10, 2);
    expect(r.owes).toBe(0.1);
    expect(r.low).toBeCloseTo(bad, 2);
    expect(r.high).toBeCloseTo(good, 2);
    expect(r.mostOwed).toBe(4_000_000); // 4% of benchmark, 425.605(d)(1)(v)
  });
  it("lowers the cap when participants' revenue is known: 8% of it", () => {
    const r = priceAgreement({ ...aco, participantRevenue: 20_000_000 }, terms, rates);
    expect(r.mostOwed).toBe(1_600_000);
    expect(r.low).toBe(-1_600_000);
  });
  it("owes nothing in a one-sided level", () => {
    const r = priceAgreement(aco, { ...terms, track: "BASIC_B", minimumSavingsRate: 0.03 }, rates);
    expect(r.owes).toBe(0);
    expect(r.mostOwed).toBe(0);
  });
  it("takes running costs off every year", () => {
    const a = priceAgreement(aco, terms, rates);
    const b = priceAgreement(aco, terms, rates, { programCost: 500_000 });
    expect(b.expected).toBeCloseTo(a.expected - 500_000, 2);
    expect(b.low).toBeCloseTo(a.low - 500_000, 2);
    // Owing is about Medicare, not about covering costs.
    expect(b.owes).toBe(a.owes);
  });
  it("raises the target and the savings by a shift, in shares of the target", () => {
    const r = priceAgreement(aco, terms, [0], { targetShift: 0.01 });
    expect(r.expected).toBeCloseTo(1_000_000 * 0.6 * 0.98, 2);
  });
});

describe("newAgreementShift: larger of the two adjustments, before and after 2027", () => {
  const at = (p: Partial<Parameters<typeof newAgreementShift>[0]>) =>
    newAgreementShift({
      track: "BASIC_E",
      regionalGap: 0,
      averageSavings: 0,
      cap: 700,
      ...p,
    });
  it("adds a quarter of average savings when prior savings is the larger (50% to 75%)", () => {
    expect(at({ averageSavings: 400 })).toBe(100);
  });
  it("cuts ENHANCED's credit for spending less than its region from 50% to 35%", () => {
    expect(at({ regionalGap: 1000 })).toBe(0);
    expect(at({ regionalGap: 1000, track: "ENHANCED" })).toBe(-150);
  });
  it("lets prior savings take over when it's now the larger", () => {
    // Was max($500, $250). Now max($350, $375).
    expect(at({ regionalGap: 1000, averageSavings: 500, track: "ENHANCED" })).toBe(-125);
  });
  it("holds both to the cap", () => {
    expect(at({ averageSavings: 1300 })).toBe(50);
    expect(at({ averageSavings: 2000 })).toBe(0);
  });
  it("gives nothing for losses or for spending more than the region", () => {
    expect(at({ regionalGap: -1000, averageSavings: -300, track: "ENHANCED" })).toBe(0);
  });
});
