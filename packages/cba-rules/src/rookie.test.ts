import { describe, expect, it } from "vitest";
import {
  CAP_BY_SEASON,
  LEAGUE_2026_27 as L,
  rookieCapHold,
  rookieContract,
  rookieScale,
  rookieScalePick,
  type LeagueYear,
  type Season,
} from "./index";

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

// Reading a contract back to its draft slot. Each case is a 2026-27 salary from the contract
// data and the slot the player was taken at (NBA draft results, 2024-2026).
describe("rookieScalePick (Exhibit B read backwards)", () => {
  const drafted = (season: Season): LeagueYear => ({
    ...L,
    season,
    salaryCap: CAP_BY_SEASON[season]!,
  });

  it("finds this year's picks from their first-year salary", () => {
    expect(rookieScalePick(14_748_000, 1, L)).toEqual({ pick: 1, exact: true }); // AJ Dybantsa
    expect(rookieScalePick(13_195_320, 1, L)).toEqual({ pick: 2, exact: true }); // Darryn Peterson
    expect(rookieScalePick(11_849_760, 1, L)).toEqual({ pick: 3, exact: true }); // Cameron Boozer
  });

  it("finds earlier picks from a later contract year, on the scale of the year they were drafted", () => {
    expect(rookieScalePick(9_523_080, 2, drafted("2025-26"))?.pick).toBe(5); // Ace Bailey
    expect(rookieScalePick(5_701_200, 2, drafted("2025-26"))?.pick).toBe(12); // Noa Essengue
    expect(rookieScalePick(4_643_520, 2, drafted("2025-26"))?.pick).toBe(16); // Yang Hansen
    expect(rookieScalePick(9_069_600, 3, drafted("2024-25"))?.pick).toBe(5); // Ron Holland
  });

  it("takes a deal under 120% of scale as the nearest slot, and says it isn't exact", () => {
    const at100 = rookieContract(10, L, 100).salaries[0];
    const r = rookieScalePick(at100, 1, L);
    expect(r?.exact).toBe(false);
    expect(r!.pick).toBeGreaterThan(10);
  });

  it("finds nothing for a salary no first-round deal pays", () => {
    expect(rookieScalePick(1_357_763, 1, L)).toBeUndefined(); // a second-round minimum
    expect(rookieScalePick(30_000_000, 1, L)).toBeUndefined();
  });
});
