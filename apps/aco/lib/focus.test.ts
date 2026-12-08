import { describe, expect, it } from "vitest";
import { ABOUT, focusHeadline, focusLevers } from "./focus";
import type { AcoYear } from "./types";

// Dollar arithmetic only: each gap from the expected rate, at the ACO's own cost per unit, from
// its CMS results-file columns (ADM, P_SNF_ADM, SNF_LOS, CapAnn_INP_All, CapAnn_SNF, CapAnn_OPD).
const aco = (over: Partial<AcoYear> = {}) =>
  ({
    aco_id: "A1",
    person_years: 10_000,
    admissions: 300,
    spend_inpatient: 4_000,
    snf_discharges: 50,
    snf_length_of_stay: 30,
    spend_snf: 1_500,
    spend_outpatient: 2_000,
    ...over,
  }) as AcoYear;

describe("focusLevers", () => {
  it("prices extra hospital stays at the ACO's own spending per stay", () => {
    const [l] = focusLevers(aco(), { admissions: 250 });
    // 50 more stays per 1,000 over 10,000 person-years, at 4,000 × 1,000 / 300 dollars each.
    expect(l!.dollars).toBeCloseTo((50 / 1000) * 10_000 * ((4_000 * 1_000) / 300));
    expect(l!.gap).toBeCloseTo(300 / 250 - 1);
    expect(l!.verdict).toBe("above");
  });

  it("prices extra nursing-facility days at its own cost per day, not per stay", () => {
    const [l] = focusLevers(aco(), { snf_length_of_stay: 24 });
    // 6 of every 30 days, of 1,500 a person over 10,000 person-years.
    expect(l!.dollars).toBeCloseTo((6 / 30) * 1_500 * 10_000);
  });

  it("prices nursing-facility stays at its own cost per stay", () => {
    const [l] = focusLevers(aco(), { snf_discharges: 40 });
    expect(l!.dollars).toBeCloseTo((10 / 1000) * 10_000 * ((1_500 * 1_000) / 50));
  });

  it("takes outpatient spending's gap per person straight to dollars", () => {
    const [l] = focusLevers(aco(), { spend_outpatient: 1_800 });
    expect(l!.dollars).toBeCloseTo(200 * 10_000);
  });

  it("calls a rate below expected a strength, with dollars below zero", () => {
    const [l] = focusLevers(aco(), { admissions: 360 });
    expect(l!.verdict).toBe("below");
    expect(l!.dollars).toBeLessThan(0);
  });

  it(`calls a gap within ${ABOUT * 100}% about expected, where the model can't tell`, () => {
    const [l] = focusLevers(aco(), { admissions: 290 });
    expect(l!.verdict).toBe("about");
  });

  it("leaves out a lever with no expected rate, or a rate CMS didn't publish", () => {
    expect(focusLevers(aco(), {})).toEqual([]);
    expect(focusLevers(aco({ snf_length_of_stay: null }), { snf_length_of_stay: 24 })).toEqual([]);
    expect(focusLevers(aco({ admissions: 0 }), { admissions: 250 })).toEqual([]);
  });

  it("puts the most money first", () => {
    const keys = focusLevers(aco(), {
      admissions: 290,
      snf_length_of_stay: 24,
      spend_outpatient: 1_800,
    }).map((l) => l.key);
    expect(keys).toEqual(["snf_length_of_stay", "spend_outpatient", "admissions"]);
  });
});

describe("focusHeadline", () => {
  const usd = (n: number) => `$${(n / 1e6).toFixed(1)}M`;
  it("leads with the biggest gap and its cost, then the clearest strength", () => {
    const levers = focusLevers(aco(), { snf_length_of_stay: 24, admissions: 360 });
    expect(focusHeadline(levers, usd)).toBe(
      "Against ACOs with patients and a market like its own, its biggest gap is days per nursing-facility stay: 25% above expected, about $3.0M a year at its own cost. Hospital stays are 17% below what its market predicts.",
    );
  });
  it("says so when it uses less on everything", () => {
    const levers = focusLevers(aco(), { admissions: 360 });
    expect(focusHeadline(levers, usd)).toBe(
      "Against ACOs with patients and a market like its own, it uses less: hospital stays 17% below.",
    );
  });
  it("says so when every gap is within what the model can tell", () => {
    expect(focusHeadline(focusLevers(aco(), { admissions: 295 }), usd)).toMatch(/about where/);
  });
});
