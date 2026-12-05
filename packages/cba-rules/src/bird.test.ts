import { describe, expect, it } from "vitest";
import { capHold, LEAGUE_2026_27 as L, resignOwnFreeAgent } from "./index";

// Re-signing a team's own free agent: Art. VII §6(b)(1)–(3) (Bird, Non-Bird, Early Bird),
// Art. VII §5(a) raises, Art. IX §1 length. Cap holds: Art. VII §4(d)(1)–(3), (5).
// Docs: docs/cba/free-agency-and-extensions.md.

describe("resignOwnFreeAgent", () => {
  it("Bird rights (§6(b)(1)): up to the max, 8% raises, five seasons", () => {
    const r = resignOwnFreeAgent({ bird: "full", priorSalary: 10_000_000, yearsOfService: 8 }, L);
    expect(r.maxFirstYear).toBe(49_488_300); // 30% of the cap at 7–9 YOS
    expect(r).toMatchObject({ raisePercent: 8, maxSeasons: 5, minSeasons: 1 });
    expect(r.rule).toBe("Art. VII §6(b)(1)");
  });

  it("Non-Bird (§6(b)(2)): the greater of 120% of prior salary or 120% of his minimum, 5% raises", () => {
    const r = resignOwnFreeAgent({ bird: "none", priorSalary: 8_000_000, yearsOfService: 4 }, L);
    expect(r.maxFirstYear).toBe(9_600_000);
    expect(r).toMatchObject({ raisePercent: 5, maxSeasons: 4 });
    const minGuy = resignOwnFreeAgent(
      { bird: "none", priorSalary: 1_000_000, yearsOfService: 0 },
      L,
    );
    expect(minGuy.maxFirstYear).toBe(Math.round(1.2 * 1_357_763));
  });

  it("Early Bird (§6(b)(3)): the greater of 175% of prior salary or 105% of last year's average salary; at least two seasons", () => {
    const r = resignOwnFreeAgent(
      {
        bird: "early",
        priorSalary: 5_000_000,
        yearsOfService: 3,
        averageSalaryPriorYear: 12_000_000,
      },
      L,
    );
    expect(r.maxFirstYear).toBe(12_600_000);
    expect(r).toMatchObject({ raisePercent: 8, maxSeasons: 4, minSeasons: 2 });
    const big = resignOwnFreeAgent(
      {
        bird: "early",
        priorSalary: 10_000_000,
        yearsOfService: 3,
        averageSalaryPriorYear: 12_000_000,
      },
      L,
    );
    expect(big.maxFirstYear).toBe(17_500_000);
  });

  it("Early Bird without the average salary gives the 175% figure and says it may be low", () => {
    const r = resignOwnFreeAgent({ bird: "early", priorSalary: 5_000_000, yearsOfService: 3 }, L);
    expect(r.maxFirstYear).toBe(8_750_000);
    expect(r.note).toMatch(/average/);
  });

  it("never above the player's max (Art. II §7)", () => {
    const r = resignOwnFreeAgent({ bird: "early", priorSalary: 30_000_000, yearsOfService: 3 }, L);
    expect(r.maxFirstYear).toBe(41_240_250);
  });
});

describe("capHold (§4(d))", () => {
  const avg = 12_000_000;

  it("Bird free agent: 150% of prior salary at or above the average, 190% below", () => {
    expect(capHold({ bird: "full", priorSalary: 20_000_000, yearsOfService: 8 }, avg, L)).toBe(
      30_000_000,
    );
    expect(capHold({ bird: "full", priorSalary: 5_000_000, yearsOfService: 8 }, avg, L)).toBe(
      9_500_000,
    );
  });

  it("after a rookie deal's second option year: 250% / 300% (§4(d)(1)(ii))", () => {
    expect(
      capHold(
        { bird: "full", priorSalary: 5_000_000, yearsOfService: 4, afterRookieScale: true },
        avg,
        L,
      ),
    ).toBe(15_000_000);
  });

  it("Early Bird 130%, Non-Bird 120% (§4(d)(2)–(3))", () => {
    expect(capHold({ bird: "early", priorSalary: 10_000_000, yearsOfService: 3 }, avg, L)).toBe(
      13_000_000,
    );
    expect(capHold({ bird: "none", priorSalary: 10_000_000, yearsOfService: 3 }, avg, L)).toBe(
      12_000_000,
    );
  });

  it("never above his max (§4(d)(5))", () => {
    expect(capHold({ bird: "full", priorSalary: 45_000_000, yearsOfService: 10 }, avg, L)).toBe(
      57_736_350,
    );
  });
});
