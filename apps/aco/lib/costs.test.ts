import { describe, expect, it } from "vitest";
import { annualCost, defaultPlans, payoff, RN_PAY, type CostPlan } from "./costs";

const plan: CostPlan = {
  staff: 4,
  staffCost: 120_000,
  perPersonMonth: 2,
  people: 10_000,
  annualFees: 50_000,
  setup: 300_000,
  years: 3,
};

describe("annualCost", () => {
  it("adds staff, per-person software, flat fees and a share of setup", () => {
    // 4 × 120k + 2 × 12 × 10k + 50k + 300k / 3
    expect(annualCost(plan)).toBe(480_000 + 240_000 + 50_000 + 100_000);
  });

  it("charges all of setup in one year when spread over less than a year", () => {
    expect(annualCost({ ...plan, years: 0 })).toBe(480_000 + 240_000 + 50_000 + 300_000);
  });

  it("never goes negative on bad input", () => {
    expect(annualCost({ ...plan, staff: -3, perPersonMonth: -1, annualFees: -5, setup: -9 })).toBe(
      0,
    );
  });
});

describe("payoff", () => {
  it("is the gain less the cost, over the cost", () => {
    const p = payoff(1_740_000, plan);
    expect(p.cost).toBe(870_000);
    expect(p.net).toBe(870_000);
    expect(p.roi).toBeCloseTo(1);
  });

  it("pays back setup from what's left each month after running costs", () => {
    // Running cost 770k a year; gain 1.37M leaves 600k a year, 50k a month, against 300k of setup.
    expect(payoff(1_370_000, plan).paybackMonths).toBeCloseTo(6);
  });

  it("never pays back when the gain doesn't cover running costs", () => {
    expect(payoff(700_000, plan).paybackMonths).toBeNull();
    expect(payoff(-100_000, plan).paybackMonths).toBeNull();
  });

  it("pays back at once with no setup", () => {
    expect(payoff(1_000_000, { ...plan, setup: 0 }).paybackMonths).toBe(0);
  });

  it("has no ROI when nothing is spent", () => {
    const free = { ...plan, staff: 0, perPersonMonth: 0, annualFees: 0, setup: 0 };
    expect(payoff(500_000, free).roi).toBeNull();
  });

  it("says what share of the gain the cost eats", () => {
    expect(payoff(1_740_000, plan).costShare).toBeCloseTo(0.5);
    expect(payoff(0, plan).costShare).toBeNull();
  });
});

describe("defaultPlans", () => {
  it("scales staff with the ACO's size, at one per 1,000 people for staff-led", () => {
    const { staffLed, assisted } = defaultPlans(12_400);
    expect(staffLed.staff).toBe(12.4);
    expect(staffLed.perPersonMonth).toBe(0);
    expect(assisted.staff).toBeCloseTo(6.2);
    expect(assisted.perPersonMonth).toBeGreaterThan(0);
    expect(assisted.people).toBe(12_400);
  });

  it("prices staff at BLS's median registered-nurse pay plus 30% for benefits", () => {
    // BLS Occupational Outlook Handbook, Registered Nurses, median pay May 2024: $93,600.
    expect(RN_PAY).toBe(93_600);
    expect(defaultPlans(1_000).staffLed.staffCost).toBe(121_680);
  });
});
