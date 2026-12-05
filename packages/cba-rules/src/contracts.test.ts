import { describe, expect, it } from "vitest";
import { checkContract, LEAGUE_2026_27 as L, maxSalary, minimumSalary } from "./index";

// Contract limits: Art. II §6(a) minimum, §7(a) maximum; Art. VII §5(a)(1)–(2) raises;
// Art. IX §1 length; Exhibit C minimum scale; Art. I (jj) scale growth. docs/cba/contracts.md.

describe("maxSalary (Art. II §7(a))", () => {
  it("is 25% / 30% / 35% of the cap by Years of Service", () => {
    expect(maxSalary({ yearsOfService: 3 }, L).amount).toBe(41_240_250);
    expect(maxSalary({ yearsOfService: 6 }, L).amount).toBe(41_240_250);
    expect(maxSalary({ yearsOfService: 7 }, L).amount).toBe(49_488_300);
    expect(maxSalary({ yearsOfService: 10 }, L).amount).toBe(57_736_350);
  });

  it("is 105% of his prior salary when that's more", () => {
    const m = maxSalary({ yearsOfService: 5, priorSalary: 45_000_000 }, L);
    expect(m.amount).toBe(47_250_000);
    expect(m.basis).toBe("105% of prior salary");
  });

  it("gives a 5th-year eligible player 30% with the Higher Max Criteria (§7(a)(i))", () => {
    expect(maxSalary({ yearsOfService: 4, higherMax: "fifth_year" }, L).amount).toBe(49_488_300);
  });

  it("gives a Designated Veteran 35% at 8–9 Years of Service (§7(a)(ii))", () => {
    expect(maxSalary({ yearsOfService: 8, higherMax: "designated_veteran" }, L).amount).toBe(
      57_736_350,
    );
    // Not eligible at 6 YOS: stays at 25%.
    expect(maxSalary({ yearsOfService: 6, higherMax: "designated_veteran" }, L).amount).toBe(
      41_240_250,
    );
  });
});

describe("minimumSalary (Art. II §6(a), Exhibit C, Art. I (jj))", () => {
  it("matches the published 2026-27 scale, grown and rounded year by year", () => {
    expect(minimumSalary(0, L)).toBe(1_357_763);
    expect(minimumSalary(2, L)).toBe(2_449_421);
    expect(minimumSalary(10, L)).toBe(3_876_529);
    expect(minimumSalary(15, L)).toBe(3_876_529); // 10+ is one row
  });
});

describe("checkContract", () => {
  it("passes a legal four-year deal with 5% raises", () => {
    const v = checkContract(
      { yearsOfService: 5, salaries: [10_000_000, 10_500_000, 11_000_000, 11_500_000] },
      L,
    );
    expect(v.ok).toBe(true);
    expect(v.problems).toEqual([]);
  });

  it("rejects a raise above 5% of the first-season salary (Art. VII §5(a)(1))", () => {
    const v = checkContract({ yearsOfService: 5, salaries: [10_000_000, 10_600_000] }, L);
    expect(v.ok).toBe(false);
    expect(v.problems[0]!.rule).toBe("Art. VII §5(a)(1)");
  });

  it("also limits cuts to 5%", () => {
    expect(checkContract({ yearsOfService: 5, salaries: [10_000_000, 9_400_000] }, L).ok).toBe(
      false,
    );
  });

  it("allows 8% raises when re-signing with Bird or Early Bird rights (§5(a)(2))", () => {
    const deal = { yearsOfService: 6, salaries: [20_000_000, 21_600_000, 23_200_000] };
    expect(checkContract({ ...deal, bird: "full" }, L).ok).toBe(true);
    expect(checkContract({ ...deal, bird: "early" }, L).ok).toBe(true);
    expect(checkContract(deal, L).ok).toBe(false);
  });

  it("allows five seasons only for a Qualifying Veteran Free Agent re-signing (Art. IX §1)", () => {
    const five = [10_000_000, 10_500_000, 11_000_000, 11_500_000, 12_000_000];
    const newTeam = checkContract({ yearsOfService: 6, salaries: five }, L);
    expect(newTeam.ok).toBe(false);
    expect(newTeam.problems[0]!.rule).toBe("Art. IX §1");
    expect(checkContract({ yearsOfService: 6, salaries: five, bird: "full" }, L).ok).toBe(true);
    expect(checkContract({ yearsOfService: 6, salaries: five, bird: "early" }, L).ok).toBe(false);
  });

  it("rejects a first season above the max", () => {
    const v = checkContract({ yearsOfService: 3, salaries: [45_000_000] }, L);
    expect(v.ok).toBe(false);
    expect(v.problems[0]!.rule).toBe("Art. II §7(a)");
    expect(v.maxFirstYear).toBe(41_240_250);
  });

  it("rejects a first season below the minimum (Art. II §6(a))", () => {
    const v = checkContract({ yearsOfService: 3, salaries: [1_500_000] }, L);
    expect(v.ok).toBe(false);
    expect(v.problems[0]!.rule).toBe("Art. II §6(a)");
  });

  it("reports the limits it used", () => {
    const v = checkContract({ yearsOfService: 10, salaries: [30_000_000], bird: "full" }, L);
    expect(v).toMatchObject({ maxFirstYear: 57_736_350, raisePercent: 8, maxSeasons: 5 });
  });
});
