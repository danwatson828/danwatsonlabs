import { describe, expect, it } from "vitest";
import { capPosition, isRepeater, LEAGUE_2026_27, taxBill, taxBracket } from "./index";

// Cases from docs/cba/cap-and-tax.md T1–T5, checked against the official CBA PDF.

describe("T1. Where a team sits (Art. VII §2(a), §2(e)(1))", () => {
  it("$190M: over the cap, under the tax and the first apron", () => {
    const p = capPosition({ teamSalary: 190_000_000 }, LEAGUE_2026_27);
    expect(p.overCap).toBe(25_039_000);
    expect(p.underTax).toBe(10_428_000);
    expect(p.underFirstApron).toBe(19_015_000);
    expect(p.underSecondApron).toBe(31_686_000);
    expect(p.headline).toBe("$10,428,000 under the tax");
  });

  it("uses Apron Team Salary for the aprons when given", () => {
    const p = capPosition({ teamSalary: 205_000_000, apronSalary: 210_000_000 }, LEAGUE_2026_27);
    expect(p.overTax).toBe(4_572_000);
    expect(p.overFirstApron).toBe(985_000);
    expect(p.headline).toBe("$985,000 over the first apron");
  });

  it("flags a payroll under the minimum team salary (§2(c))", () => {
    const p = capPosition({ teamSalary: 140_000_000 }, LEAGUE_2026_27);
    expect(p.underMinimum).toBe(8_465_000);
    expect(p.headline).toBe("$8,465,000 under the salary floor");
  });
});

describe("T2. Tax bracket (Art. VII §2(d)(1))", () => {
  it("$5M × cap ÷ 2023-24 cap", () => {
    expect(taxBracket(LEAGUE_2026_27)).toBeCloseTo(6_063_806.32, 2);
  });
});

describe("T3. Tax bill (Art. VII §2(d)(2))", () => {
  const over = (n: number) => LEAGUE_2026_27.taxLevel + n;

  it("$15M over, standard rates", () => {
    expect(taxBill({ taxSalary: over(15_000_000) }, LEAGUE_2026_27).amount).toBeCloseTo(
      23_696_920,
      0,
    );
  });

  it("$15M over, repeater rates", () => {
    expect(
      taxBill({ taxSalary: over(15_000_000), repeater: true }, LEAGUE_2026_27).amount,
    ).toBeCloseTo(53_696_920, 0);
  });

  it("$30M over runs into the fifth bracket at $5.25", () => {
    const b = taxBill({ taxSalary: over(30_000_000) }, LEAGUE_2026_27);
    expect(b.amount).toBeCloseTo(93_830_034, 0);
    expect(b.brackets).toHaveLength(5);
    expect(b.brackets[4]!.rate).toBe(5.25);
  });

  it("at or under the tax level: $0", () => {
    expect(taxBill({ taxSalary: LEAGUE_2026_27.taxLevel }, LEAGUE_2026_27).amount).toBe(0);
  });

  it("is labelled an estimate until the last regular-season game (T5, §2(d)(1)(i))", () => {
    const b = taxBill({ taxSalary: over(1_000_000) }, LEAGUE_2026_27);
    expect(b.estimate).toBe(true);
    expect(b.rules).toContain("Art. VII §2(d)(1)(i)");
  });
});

describe("T4. Repeater: over the tax in 3 of the 4 previous seasons (Art. VII §2(d)(2))", () => {
  it("three of four → repeater", () => {
    expect(
      isRepeater(
        { "2022-23": true, "2023-24": true, "2024-25": false, "2025-26": true },
        "2026-27",
      ),
    ).toBe(true);
  });

  it("two of four → standard", () => {
    expect(
      isRepeater(
        { "2022-23": true, "2023-24": false, "2024-25": false, "2025-26": true },
        "2026-27",
      ),
    ).toBe(false);
  });

  it("missing a season → can't tell", () => {
    expect(isRepeater({ "2023-24": true, "2024-25": false, "2025-26": true }, "2026-27")).toBe(
      "cant_tell",
    );
  });

  it("three over with one missing is already a repeater", () => {
    expect(isRepeater({ "2023-24": true, "2024-25": true, "2025-26": true }, "2026-27")).toBe(true);
  });
});
