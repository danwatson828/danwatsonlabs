// CMS, Shared Savings and Losses, Assignment and Quality Performance Standard Methodology
// Specifications, version 14 (April 2026), section 3.2.4. 42 CFR 425.605(a)(1)(i)–(ii) and
// 425.610(a)(2)(i)–(ii).
import { describe, expect, it } from "vitest";
import { applyRiskCap, riskHeadroom, riskRule, type RiskProfile } from "./risk";

const flat = (n: number) => ({ esrd: n, dis: n, agdu: n, agnd: n });

describe("riskRule", () => {
  it("picks the rule by when the agreement started (spec 3.2.4.1 and 3.2.4.2)", () => {
    expect(riskRule("2019-07-01")).toBe("pathways");
    expect(riskRule("2023-01-01")).toBe("pathways");
    expect(riskRule("2024-01-01")).toBe("demographic");
    expect(riskRule("2026-01-01")).toBe("demographic");
  });

  it("has no rule here for agreements before July 2019", () => {
    expect(riskRule("2019-01-01")).toBeNull();
    expect(riskRule("2016-01-01")).toBeNull();
  });
});

describe("3 percent cap: agreements from July 2019 to 2023 (spec 3.2.4.1)", () => {
  // Spec v14, Table 3.
  const table3: RiskProfile = {
    rule: "pathways",
    hccBy3: { esrd: 1.031, dis: 1.123, agdu: 0.987, agnd: 1.025 },
    hccPy: { esrd: 1.054, dis: 1.074, agdu: 1.046, agnd: 1.001 },
    weights: flat(1),
  };

  it("reproduces Table 3: only aged/dual, at 1.060, is cut to 1.030", () => {
    const r = applyRiskCap(table3);
    expect(r.ratios.esrd).toBeCloseTo(1.022, 3);
    expect(r.ratios.dis).toBeCloseTo(0.956, 3);
    expect(r.ratios.agdu).toBe(1.03);
    expect(r.ratios.agnd).toBeCloseTo(0.977, 3);
    expect(r.atCap).toEqual({ esrd: false, dis: false, agdu: true, agnd: false });
  });

  it("caps each type on its own, whatever the others do", () => {
    const r = applyRiskCap({ ...table3, hccBy3: flat(1), hccPy: { ...flat(0.9), agnd: 1.2 } });
    expect(r.ratios.agnd).toBe(1.03);
    expect(r.ratios.esrd).toBeCloseTo(0.9, 10);
    expect(r.capped).toBe(true);
  });

  it("never caps a fall in risk scores", () => {
    const r = applyRiskCap({ ...table3, hccBy3: flat(1), hccPy: flat(0.8) });
    expect(r.ratios.dis).toBeCloseTo(0.8, 10);
    expect(r.capped).toBe(false);
  });

  it("allows exactly 3 percent", () => {
    const r = applyRiskCap({ ...table3, hccBy3: flat(1), hccPy: flat(1.03) });
    expect(r.ratios.agnd).toBeCloseTo(1.03, 10);
  });

  it("needs no demographic scores", () => {
    expect(applyRiskCap(table3).limit).toEqual(flat(1.03));
  });
});

describe("demographic plus 3 percent cap: agreements from 2024 (spec 3.2.4.2)", () => {
  // Spec v14, Table 4.
  const table4: RiskProfile = {
    rule: "demographic",
    hccBy3: flat(1),
    hccPy: { esrd: 0.98, dis: 1.05, agdu: 1.089, agnd: 1.076 },
    demogBy3: flat(1),
    demogPy: { esrd: 1.035, dis: 1.02, agdu: 0.99, agnd: 1.03 },
    weights: { esrd: 0.05, dis: 0.075, agdu: 0.08, agnd: 0.795 },
  };

  it("reproduces Table 4: cap 1.056, applied since 1.070 is above it", () => {
    const r = applyRiskCap(table4);
    expect(r.limit.agnd).toBeCloseTo(1.056, 3);
    expect(r.capped).toBe(true);
    expect(r.ratios.esrd).toBeCloseTo(0.98, 10);
    expect(r.ratios.dis).toBeCloseTo(1.05, 10);
    expect(r.ratios.agdu).toBeCloseTo(1.056, 3);
    expect(r.ratios.agnd).toBeCloseTo(1.056, 3);
    expect(r.atCap).toEqual({ esrd: false, dis: false, agdu: true, agnd: true });
  });

  it("applies no cap below it, even to a type above the cap (Step 6)", () => {
    const r = applyRiskCap({ ...table4, hccPy: { ...flat(1), agdu: 1.2 } });
    expect(r.capped).toBe(false);
    expect(r.ratios.agdu).toBeCloseTo(1.2, 10);
  });

  it("applies the cap when the aggregate equals it (greater than or equal, Step 6)", () => {
    const even = { ...table4, demogPy: flat(1), weights: flat(1) };
    expect(applyRiskCap({ ...even, hccPy: flat(1.03) }).subject).toBe(true);
    expect(applyRiskCap({ ...even, hccPy: flat(1.0299) }).subject).toBe(false);
  });

  it("refuses to run without demographic scores", () => {
    expect(() => applyRiskCap({ ...table4, demogPy: undefined })).toThrow(/demographic/);
  });
});

describe("riskHeadroom", () => {
  it("is how far every score can rise before nothing more counts", () => {
    const p: RiskProfile = {
      rule: "pathways",
      hccBy3: flat(1),
      hccPy: { esrd: 1, dis: 1.01, agdu: 1.03, agnd: 1.04 },
      weights: flat(1),
    };
    expect(riskHeadroom(p)).toBeCloseTo(0.03, 10);
  });

  it("is zero when every type is at or past the cap", () => {
    const p: RiskProfile = {
      rule: "pathways",
      hccBy3: flat(1),
      hccPy: flat(1.05),
      weights: flat(1),
    };
    expect(riskHeadroom(p)).toBe(0);
  });

  it("uses the demographic cap from 2024", () => {
    const p: RiskProfile = {
      rule: "demographic",
      hccBy3: flat(1),
      hccPy: flat(1),
      demogBy3: flat(1),
      demogPy: flat(1.02),
      weights: flat(1),
    };
    expect(riskHeadroom(p)).toBeCloseTo(0.05, 10);
  });

  it("ignores a type with no weight", () => {
    const p: RiskProfile = {
      rule: "pathways",
      hccBy3: flat(1),
      hccPy: { ...flat(1.03), esrd: 0.5 },
      weights: { ...flat(1), esrd: 0 },
    };
    expect(riskHeadroom(p)).toBe(0);
  });
});
