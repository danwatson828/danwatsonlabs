import { describe, expect, it } from "vitest";
import { checkAggregation, checkCash, checkRoster, cashLimit, LEAGUE_2026_27 } from "./index";

// Cases from docs/cba/trade-rules.md C1, C2, E1, E3, checked against the official CBA PDF.

describe("C1. Two months before re-aggregating (Art. VII §6(j)(4)(i))", () => {
  const trade = (tradeDate: string, acquiredOn: string) =>
    checkAggregation(
      {
        tradeDate,
        method: "aggregated",
        incomingCount: 1,
        outgoing: [{ name: "P", acquiredViaExceptionOn: acquiredOn }, { name: "Q" }],
      },
      LEAGUE_2026_27,
    );

  it("acquired Nov 20: can't be combined on Jan 10", () => {
    const v = trade("2027-01-10", "2026-11-20");
    expect(v.status).toBe("not_legal");
    expect(v.rules).toContain("Art. VII §6(j)(4)(i)");
    expect(v.explanation).toContain("P");
    expect(v.explanation).toContain("Jan 20, 2027");
  });

  it("acquired Nov 20: can be combined on Jan 20", () => {
    expect(trade("2027-01-20", "2026-11-20").status).toBe("legal");
  });

  it("acquired Dec 10 (by Dec 16): free from the day before the deadline", () => {
    expect(trade("2027-02-09", "2026-12-10").status).toBe("not_legal");
    expect(trade("2027-02-10", "2026-12-10").status).toBe("legal");
  });

  it("acquired Dec 20 (after Dec 16): no deadline-eve release", () => {
    expect(trade("2027-02-10", "2026-12-20").status).toBe("not_legal");
  });

  it("doesn't apply when the team isn't aggregating (one player out, or cap room)", () => {
    const one = checkAggregation(
      {
        tradeDate: "2027-01-10",
        method: "expanded",
        incomingCount: 1,
        outgoing: [{ name: "P", acquiredViaExceptionOn: "2026-11-20" }],
      },
      LEAGUE_2026_27,
    );
    expect(one.status).toBe("legal");
    const room = checkAggregation(
      {
        tradeDate: "2027-01-10",
        method: "room",
        incomingCount: 1,
        outgoing: [{ name: "P", acquiredViaExceptionOn: "2026-11-20" }, { name: "Q" }],
      },
      LEAGUE_2026_27,
    );
    expect(room.status).toBe("legal");
  });
});

describe("C2. Minimum-salary players in 3-for-fewer trades (Art. VII §6(j)(4)(ii))", () => {
  const trade = (tradeDate: string, incomingCount: number) =>
    checkAggregation(
      {
        tradeDate,
        method: "aggregated",
        incomingCount,
        outgoing: [
          { name: "A" },
          { name: "B", minimumTradedPlayer: true },
          { name: "C", minimumTradedPlayer: true },
        ],
      },
      LEAGUE_2026_27,
    );

  it("Nov 1: two minimum players in a 3-for-1 is not legal", () => {
    const v = trade("2026-11-01", 1);
    expect(v.status).toBe("not_legal");
    expect(v.rules).toContain("Art. VII §6(j)(4)(ii)");
  });

  it("Dec 20 (between Dec 15 and the deadline): allowed", () => {
    expect(trade("2026-12-20", 1).status).toBe("legal");
  });

  it("deadline day is still inside the window", () => {
    expect(trade("2027-02-11", 1).status).toBe("legal");
  });

  it("3-for-3 isn't affected", () => {
    expect(trade("2026-11-01", 3).status).toBe("legal");
  });
});

describe("E1. Cash limit: 5.15% of the cap, paid and received counted apart (Art. VII §8(a))", () => {
  it("2026-27 limit is $8,495,491.50", () => {
    expect(cashLimit(LEAGUE_2026_27)).toBeCloseTo(8_495_491.5, 2);
  });

  it("$5M received earlier plus $4M now is over", () => {
    const v = checkCash(
      { receivedSoFar: 5_000_000, receiving: 4_000_000, apronSalaryAfter: 190_000_000 },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("not_legal");
    expect(v.rules).toContain("Art. VII §8(a)");
  });

  it("paid and received aren't netted: paying $5M doesn't free room to receive", () => {
    const v = checkCash(
      {
        paidSoFar: 5_000_000,
        receivedSoFar: 8_000_000,
        receiving: 1_000_000,
        apronSalaryAfter: 190_000_000,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("not_legal");
  });

  it("within the limit is legal and says what's left", () => {
    const v = checkCash(
      { paidSoFar: 2_000_000, paying: 3_000_000, apronSalaryAfter: 190_000_000 },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("legal");
    expect(v.payRemaining).toBeCloseTo(3_495_491.5, 2);
  });

  it("a team over the second apron after the trade can't pay cash (§2(e)(4) row I)", () => {
    const v = checkCash({ paying: 1_000_000, apronSalaryAfter: 222_000_000 }, LEAGUE_2026_27);
    expect(v.status).toBe("not_legal");
    expect(v.rules).toContain("Art. VII §2(e)(4) row I");
  });

  it("a team over the second apron may still receive cash", () => {
    const v = checkCash({ receiving: 1_000_000, apronSalaryAfter: 222_000_000 }, LEAGUE_2026_27);
    expect(v.status).toBe("legal");
  });
});

describe("E3. Roster size (Art. XXIX §2)", () => {
  it("in season: 15 + 3 in − 2 out = 16 needs a roster move", () => {
    const v = checkRoster({
      phase: "regular_season",
      playersBefore: 15,
      playersIn: 3,
      playersOut: 2,
    });
    expect(v.status).toBe("needs_roster_move");
    expect(v.playersAfter).toBe(16);
    expect(v.rules).toContain("Art. XXIX §2(a)");
  });

  it("in season: 15 stays legal", () => {
    expect(
      checkRoster({ phase: "regular_season", playersBefore: 15, playersIn: 1, playersOut: 1 })
        .status,
    ).toBe("legal");
  });

  it("in season: 13 is allowed only for a short time", () => {
    const v = checkRoster({
      phase: "regular_season",
      playersBefore: 14,
      playersIn: 1,
      playersOut: 2,
    });
    expect(v.status).toBe("short_for_now");
    expect(v.rules).toContain("Art. XXIX §2(b)(i)");
  });

  it("in season: 11 needs a roster move", () => {
    expect(
      checkRoster({ phase: "regular_season", playersBefore: 13, playersIn: 0, playersOut: 2 })
        .status,
    ).toBe("needs_roster_move");
  });

  it("each two-way player on the active or inactive list raises both limits by one (§2(c))", () => {
    const v = checkRoster({
      phase: "regular_season",
      playersBefore: 15,
      playersIn: 1,
      playersOut: 0,
      twoWayOnLists: 1,
    });
    expect(v.status).toBe("legal");
  });

  it("off season: up to 21 including two-way (§2(d))", () => {
    expect(
      checkRoster({ phase: "offseason", playersBefore: 20, playersIn: 1, playersOut: 0 }).status,
    ).toBe("legal");
    expect(
      checkRoster({ phase: "offseason", playersBefore: 21, playersIn: 1, playersOut: 0 }).status,
    ).toBe("needs_roster_move");
  });
});
