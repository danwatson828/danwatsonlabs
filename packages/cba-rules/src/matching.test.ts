import { describe, expect, it } from "vitest";
import { checkSalaryMatching, expandedAddOn, LEAGUE_2026_27 } from "./index";

// Cases from docs/cba/trade-rules.md (A1–A5, B1, B2, B4).
// Citations are to the 2023 NBA–NBPA CBA, Article VII.

const BELOW_FIRST_APRON = 200_000_000;
const OVER_CAP = 180_000_000;

describe("2026-27 league figures (NBA release, June 30, 2026)", () => {
  it("derives the matching add-on: $7.5M × cap ÷ 2023-24 cap (Art. VII §6(j)(1)(iv))", () => {
    expect(expandedAddOn(LEAGUE_2026_27)).toBeCloseTo(9_095_709.49, 2);
  });
});

describe("A1. Expanded traded player exception (Art. VII §6(j)(1)(iv))", () => {
  const side = (out: number, incoming: number) => ({
    outgoing: [out],
    incoming,
    teamSalaryBefore: OVER_CAP,
    apronSalaryAfter: BELOW_FIRST_APRON,
  });

  it("small salaries: 200% + $250K", () => {
    const v = checkSalaryMatching(side(5_000_000, 10_250_000), LEAGUE_2026_27);
    expect(v.status).toBe("legal");
    expect(v.method).toBe("expanded");
    expect(v.maxIncoming).toBe(10_250_000);
  });

  it("one dollar over the 200% limit is not legal", () => {
    const v = checkSalaryMatching(side(5_000_000, 10_250_001), LEAGUE_2026_27);
    expect(v.status).toBe("not_legal");
    expect(v.shortBy).toBe(1);
  });

  it("middle salaries: outgoing + the add-on", () => {
    expect(checkSalaryMatching(side(20_000_000, 29_095_709), LEAGUE_2026_27).status).toBe("legal");
    expect(checkSalaryMatching(side(20_000_000, 29_095_710), LEAGUE_2026_27).status).toBe(
      "not_legal",
    );
  });

  it("large salaries: 125% + $250K", () => {
    const v = checkSalaryMatching(side(40_000_000, 50_250_000), LEAGUE_2026_27);
    expect(v.status).toBe("legal");
    expect(v.maxIncoming).toBe(50_250_000);
  });
});

describe("A2/A3. Standard and aggregated exceptions: 100% + $250K (Art. VII §6(j)(1)(i)–(ii))", () => {
  it("one player out, team barred from the expanded exception, takes back 100% + $250K", () => {
    const v = checkSalaryMatching(
      {
        outgoing: [10_000_000],
        incoming: 10_250_000,
        teamSalaryBefore: OVER_CAP,
        apronSalaryAfter: BELOW_FIRST_APRON,
        usedTaxpayerMle: true,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("legal");
    expect(v.method).toBe("standard");
  });

  it("two players out combine to 100% + $250K", () => {
    const v = checkSalaryMatching(
      {
        outgoing: [6_000_000, 4_000_000],
        incoming: 10_250_000,
        teamSalaryBefore: OVER_CAP,
        apronSalaryAfter: BELOW_FIRST_APRON,
        usedTaxpayerMle: true,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("legal");
    expect(v.method).toBe("aggregated");
  });
});

describe("A4. Over the first apron after the trade: no $250K, no expanded exception (Art. VII §6(j)(3); §2(e)(4) row E)", () => {
  const side = (incoming: number) => ({
    outgoing: [10_000_000],
    incoming,
    teamSalaryBefore: OVER_CAP,
    apronSalaryAfter: 210_000_000,
  });

  it("taking back more than 100% is not legal", () => {
    const v = checkSalaryMatching(side(10_100_000), LEAGUE_2026_27);
    expect(v.status).toBe("not_legal");
    expect(v.maxIncoming).toBe(10_000_000);
    expect(v.rules).toContain("Art. VII §6(j)(3)");
  });

  it("taking back exactly 100% is legal", () => {
    expect(checkSalaryMatching(side(10_000_000), LEAGUE_2026_27).status).toBe("legal");
  });
});

describe("A5. Team under the cap: room + $250K (Art. VII §6(j)(1)(v))", () => {
  const side = (incoming: number) => ({
    outgoing: [],
    incoming,
    teamSalaryBefore: 150_000_000,
    apronSalaryAfter: 170_000_000,
  });

  it("room of $14,961,000 + $250K", () => {
    const v = checkSalaryMatching(side(15_211_000), LEAGUE_2026_27);
    expect(v.status).toBe("legal");
    expect(v.method).toBe("room");
  });

  it("one dollar more is not legal", () => {
    expect(checkSalaryMatching(side(15_211_001), LEAGUE_2026_27).status).toBe("not_legal");
  });

  it("can't tell when only the room-after-outgoing reading would allow it", () => {
    // Whether outgoing salary leaves before room is measured isn't stated (trade-rules.md, Not verified #4).
    const v = checkSalaryMatching(
      {
        outgoing: [1_000_000],
        incoming: 16_000_000,
        teamSalaryBefore: 150_000_000,
        apronSalaryAfter: 170_000_000,
        usedTaxpayerMle: true,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("cant_tell");
  });
});

describe("Teams well under the cap can't use the standard or aggregated exceptions (Art. VII §6(n)(1))", () => {
  it("can't tell when only a standard exception would allow it", () => {
    // §6(n)(1): standard and aggregated exceptions need Team Salary at or above the cap,
    // or below it by less than the team's exceptions. Not modeled yet, so don't guess.
    const v = checkSalaryMatching(
      {
        outgoing: [10_000_000],
        incoming: 10_200_000,
        teamSalaryBefore: 164_000_000,
        apronSalaryAfter: 165_000_000,
        usedTaxpayerMle: true,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("cant_tell");
    expect(v.rules).toContain("Art. VII §6(n)(1)");
  });
});

describe("B2. Over the second apron after the trade: no aggregation (Art. VII §2(e)(4) row H)", () => {
  it("two players out for one is not legal", () => {
    const v = checkSalaryMatching(
      {
        outgoing: [8_000_000, 7_000_000],
        incoming: 14_000_000,
        teamSalaryBefore: 215_000_000,
        apronSalaryAfter: 222_000_000,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("not_legal");
    expect(v.rules).toContain("Art. VII §2(e)(4) row H");
  });

  it("one player out for less salary is still legal", () => {
    const v = checkSalaryMatching(
      {
        outgoing: [15_000_000],
        incoming: 14_000_000,
        teamSalaryBefore: 215_000_000,
        apronSalaryAfter: 222_000_000,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("legal");
    expect(v.method).toBe("standard");
  });
});

describe("B4. Taxpayer MLE users can't use the expanded exception (Art. VII §2(e)(2)(iii))", () => {
  it("200% matching is not legal after signing with the taxpayer MLE", () => {
    const v = checkSalaryMatching(
      {
        outgoing: [5_000_000],
        incoming: 10_000_000,
        teamSalaryBefore: OVER_CAP,
        apronSalaryAfter: BELOW_FIRST_APRON,
        usedTaxpayerMle: true,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("not_legal");
    expect(v.maxIncoming).toBe(5_250_000);
  });
});

describe("Nothing coming back", () => {
  it("a team taking back no salary passes matching", () => {
    const v = checkSalaryMatching(
      {
        outgoing: [10_000_000],
        incoming: 0,
        teamSalaryBefore: OVER_CAP,
        apronSalaryAfter: 170_000_000,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("legal");
  });
});

describe("Verdicts explain themselves", () => {
  it("says the limit, the incoming salary and the rule in plain words", () => {
    const v = checkSalaryMatching(
      {
        outgoing: [5_000_000],
        incoming: 11_000_000,
        teamSalaryBefore: OVER_CAP,
        apronSalaryAfter: BELOW_FIRST_APRON,
      },
      LEAGUE_2026_27,
    );
    expect(v.explanation).toContain("$11,000,000");
    expect(v.explanation).toContain("$10,250,000");
    expect(v.explanation).toContain("$750,000");
  });
});

describe("Which exception a team uses: the least restrictive one that fits", () => {
  // A team is hard-capped for *using* the expanded exception (Art. VII §2(e)(4) row E) or for
  // aggregating (row H). A trade that fits the standard exception doesn't use either, so the
  // verdict names the exception the team would actually use, not the most generous one.
  const side = (outgoing: number[], incoming: number) => ({
    outgoing,
    incoming,
    teamSalaryBefore: OVER_CAP,
    apronSalaryAfter: BELOW_FIRST_APRON,
  });

  it("a 1-for-1 within 100% + $250K uses the standard exception", () => {
    const v = checkSalaryMatching(side([30_300_000], 30_000_000), LEAGUE_2026_27);
    expect(v.status).toBe("legal");
    expect(v.method).toBe("standard");
    // The most it could take back is still reported.
    expect(v.maxIncoming).toBeCloseTo(30_300_000 + expandedAddOn(LEAGUE_2026_27), 0);
  });

  it("needs the expanded exception only above 100% + $250K", () => {
    expect(checkSalaryMatching(side([10_000_000], 10_250_000), LEAGUE_2026_27).method).toBe(
      "standard",
    );
    expect(checkSalaryMatching(side([10_000_000], 10_250_001), LEAGUE_2026_27).method).toBe(
      "expanded",
    );
  });

  it("two out within 100% + $250K aggregate rather than use the expanded exception", () => {
    const v = checkSalaryMatching(side([6_000_000, 4_000_000], 9_000_000), LEAGUE_2026_27);
    expect(v.method).toBe("aggregated");
  });
});
