import { describe, expect, it } from "vitest";
import { LEAGUE_2026_27 as L, rookieCapHold, rookieContract, rookieScale } from "./index";

// Rookie scale: Art. VIII §1(a)–(c), Exhibit B, Art. I (iii) (yearly growth with the cap),
// Art. VII §4(e)(1) (cap hold). docs/cba/rookies-and-draft.md.

describe("rookieScale", () => {
  it("grows Exhibit B by each year's cap increase, to the nearest $100", () => {
    const s = rookieScale(1, L);
    expect(s.scale).toEqual([12_290_000, 12_904_800, 13_519_200]);
    expect(s.fourthYearPct).toBe(26.1);
    expect(s.qualifyingOfferPct).toBe(40);
    expect(rookieScale(30, L).scale[0]).toBe(2_439_000);
  });

  it("matches the 2025 No. 1 pick's published 120% deal, $62,730,225 over four years", () => {
    const c = rookieContract(1, { ...L, season: "2025-26", salaryCap: 154_647_000 });
    expect(c.salaries[0]).toBe(13_825_920);
    expect(c.salaries.reduce((a, b) => a + b, 0)).toBe(62_730_225);
  });

  it("throws for a pick outside 1–30", () => {
    expect(() => rookieScale(31, L)).toThrow();
  });
});

describe("rookieContract (Art. VIII §1(a), (c)(i))", () => {
  it("is two seasons plus two team options; the 4th is a set raise over the 3rd", () => {
    const c = rookieContract(1, L);
    expect(c.salaries).toEqual([14_748_000, 15_485_760, 16_223_040, 20_457_253]);
    expect(c.options).toEqual(["none", "none", "team", "team"]);
  });

  it("can be signed for 80–120% of scale, never below the minimum", () => {
    expect(rookieContract(30, L, 80).salaries[0]).toBe(1_951_200);
    expect(() => rookieContract(30, L, 79)).toThrow(/80/);
    expect(() => rookieContract(30, L, 121)).toThrow(/120/);
  });
});

describe("rookieCapHold (Art. VII §4(e)(1))", () => {
  it("is 120% of the pick's scale amount from the moment he's drafted", () => {
    expect(rookieCapHold(1, L)).toBe(14_748_000);
  });
});
