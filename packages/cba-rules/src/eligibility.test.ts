import { describe, expect, it } from "vitest";
import { checkTradeEligibility, LEAGUE_2026_27, type EligibilityInput } from "./index";

// Cases from docs/cba/trade-rules.md D1–D5. Citations: 2023 CBA, Article VII §8,
// checked against the official PDF. Time periods count calendar days (Art. XLII §2).

const check = (input: EligibilityInput) => checkTradeEligibility(input, LEAGUE_2026_27);

describe("2026-27 trade deadline (NBA.com key dates)", () => {
  it("is Feb 11, 2027", () => {
    expect(LEAGUE_2026_27.tradeDeadline).toBe("2027-02-11");
  });
});

describe("D1. Newly signed free agents (Art. VII §8(d)(ii))", () => {
  it("signed July 6: tradable from Dec 15 (Dec 15 is later than three months)", () => {
    const signing = { date: "2026-07-06", kind: "free_agent" } as const;
    expect(check({ tradeDate: "2026-12-14", signing }).status).toBe("not_tradable");
    const v = check({ tradeDate: "2026-12-15", signing });
    expect(v.status).toBe("tradable");
  });

  it("signed Oct 1: tradable from Jan 1 (three months is later than Dec 15)", () => {
    const v = check({
      tradeDate: "2026-12-20",
      signing: { date: "2026-10-01", kind: "free_agent" },
    });
    expect(v.status).toBe("not_tradable");
    expect(v.earliestDate).toBe("2027-01-01");
    expect(v.rules).toContain("Art. VII §8(d)(ii)");
  });

  it("three months from Nov 30 lands on the last day of February (trade-rules.md, Not verified)", () => {
    const v = check({
      tradeDate: "2027-01-10",
      signing: { date: "2026-11-30", kind: "free_agent" },
    });
    expect(v.earliestDate).toBe("2027-02-28");
  });

  it("a two-way contract converted to standard counts as a free-agent signing on that date", () => {
    const v = check({
      tradeDate: "2027-01-10",
      signing: { date: "2026-11-01", kind: "two_way_conversion" },
    });
    expect(v.status).toBe("not_tradable");
    expect(v.earliestDate).toBe("2027-02-01");
  });

  it("doesn't apply to the first trade of a sign-and-trade", () => {
    const v = check({
      tradeDate: "2026-07-10",
      signing: { date: "2026-07-08", kind: "free_agent", signAndTrade: true },
    });
    expect(v.status).toBe("tradable");
  });
});

describe("D1. Bird re-signing over the cap with a raise over 120% (Art. VII §8(d)(iii))", () => {
  const birdRaise = {
    date: "2026-07-06",
    kind: "free_agent",
    birdRightsWithPriorTeam: true,
    teamOverCapAfterSigning: true,
    firstYearSalary: 30_000_000,
    priorSalary: 20_000_000,
  } as const;

  it("waits until Jan 15", () => {
    const v = check({ tradeDate: "2026-12-20", signing: birdRaise });
    expect(v.status).toBe("not_tradable");
    expect(v.earliestDate).toBe("2027-01-15");
    expect(v.rules).toContain("Art. VII §8(d)(iii)");
  });

  it("a raise of exactly 120% uses the Dec 15 rule", () => {
    const v = check({
      tradeDate: "2026-12-20",
      signing: { ...birdRaise, firstYearSalary: 24_000_000 },
    });
    expect(v.status).toBe("tradable");
  });

  it("team under the cap after signing uses the Dec 15 rule", () => {
    const v = check({
      tradeDate: "2026-12-20",
      signing: { ...birdRaise, teamOverCapAfterSigning: false },
    });
    expect(v.status).toBe("tradable");
  });

  it("can't tell when the over-the-cap fact is missing", () => {
    const v = check({
      tradeDate: "2026-12-20",
      signing: { ...birdRaise, teamOverCapAfterSigning: undefined },
    });
    expect(v.status).toBe("cant_tell");
  });
});

describe("D2. Drafted rookies and two-way signings: 30 days (Art. VII §8(d)(i))", () => {
  it("signed July 10: not tradable July 30, tradable Aug 9", () => {
    const signing = { date: "2026-07-10", kind: "draft_rookie" } as const;
    expect(check({ tradeDate: "2026-07-30", signing }).status).toBe("not_tradable");
    expect(check({ tradeDate: "2026-08-09", signing }).status).toBe("tradable");
  });

  it("applies to two-way signings too", () => {
    const v = check({ tradeDate: "2026-08-01", signing: { date: "2026-07-10", kind: "two_way" } });
    expect(v.status).toBe("not_tradable");
    expect(v.earliestDate).toBe("2026-08-09");
  });
});

describe("D3. Extensions (Art. VII §8(f))", () => {
  it("a five-season extension waits six months (§8(f)(i))", () => {
    const v = check({
      tradeDate: "2027-02-01",
      extension: { date: "2026-10-01", kind: "restricted" },
    });
    expect(v.status).toBe("not_tradable");
    expect(v.earliestDate).toBe("2027-04-01");
    expect(v.rules).toContain("Art. VII §8(f)(i)");
  });

  it("a renegotiation waits six months (§8(f)(i))", () => {
    const v = check({
      tradeDate: "2026-12-01",
      extension: { date: "2026-08-01", kind: "renegotiation" },
    });
    expect(v.earliestDate).toBe("2027-02-01");
  });

  it("a designated veteran extension waits one year (§8(f)(ii))", () => {
    const v = check({
      tradeDate: "2027-07-31",
      extension: { date: "2026-08-01", kind: "designated_veteran" },
    });
    expect(v.status).toBe("not_tradable");
    expect(v.earliestDate).toBe("2027-08-01");
  });

  it("an ordinary extension has no wait", () => {
    const v = check({
      tradeDate: "2026-10-02",
      extension: { date: "2026-10-01", kind: "ordinary" },
    });
    expect(v.status).toBe("tradable");
  });
});

describe("D4. One-year contract with Bird rights needs consent (Art. VII §8(b))", () => {
  it("needs the player's consent", () => {
    const v = check({
      tradeDate: "2027-01-20",
      contract: { oneYear: true, wouldHaveBirdRights: true },
    });
    expect(v.status).toBe("needs_consent");
    expect(v.rules).toContain("Art. VII §8(b)");
  });

  it("no consent needed if he gave up the right at signing", () => {
    const v = check({
      tradeDate: "2027-01-20",
      contract: { oneYear: true, wouldHaveBirdRights: true, waivedConsentRight: true },
    });
    expect(v.status).toBe("tradable");
  });

  it("doesn't apply to two-way players", () => {
    const v = check({
      tradeDate: "2027-01-20",
      contract: { oneYear: true, wouldHaveBirdRights: true, twoWay: true },
    });
    expect(v.status).toBe("tradable");
  });
});

describe("D5. No trade after the deadline in a contract's possible last season (Art. VII §8(c))", () => {
  it("contract ending in 2026-27: not tradable June 20, 2027", () => {
    const v = check({ tradeDate: "2027-06-20", contract: { couldEndThisSeason: true } });
    expect(v.status).toBe("not_tradable");
    expect(v.rules).toContain("Art. VII §8(c)");
    expect(v.earliestDate).toBeUndefined();
  });

  it("still tradable on deadline day", () => {
    const v = check({ tradeDate: "2027-02-11", contract: { couldEndThisSeason: true } });
    expect(v.status).toBe("tradable");
  });

  it("a contract running past this season is not affected", () => {
    const v = check({ tradeDate: "2027-06-20", contract: { couldEndThisSeason: false } });
    expect(v.status).toBe("tradable");
  });
});

describe("Several rules at once", () => {
  it("uses the latest date and lists every rule", () => {
    const v = check({
      tradeDate: "2026-12-20",
      signing: { date: "2026-10-01", kind: "free_agent" },
      extension: { date: "2026-10-01", kind: "renegotiation" },
    });
    expect(v.status).toBe("not_tradable");
    expect(v.earliestDate).toBe("2027-04-01");
    expect(v.rules).toEqual(["Art. VII §8(d)(ii)", "Art. VII §8(f)(i)"]);
  });

  it("explains in plain words", () => {
    const v = check({
      tradeDate: "2026-12-20",
      signing: { date: "2026-10-01", kind: "free_agent" },
    });
    expect(v.explanation).toContain("Jan 1, 2027");
  });
});
