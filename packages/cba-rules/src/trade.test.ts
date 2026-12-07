import { describe, expect, it } from "vitest";
import { checkHardCap, checkTrade, LEAGUE_2026_27, type TradeTeam } from "./index";

// B1–B3 hard caps (Art. VII §2(e)(2)(i), §2(e)(4) rows E, H, I) and the combined trade check.

describe("B3. Hard caps (Art. VII §2(e)(2)(i))", () => {
  it("a team already hard-capped at the first apron can't go over it", () => {
    const v = checkHardCap(
      {
        hardCappedAt: "first",
        apronSalaryAfter: 209_100_000,
        method: "standard",
        outgoingCount: 1,
      },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("not_legal");
    expect(v.rules).toContain("Art. VII §2(e)(2)(i)");
  });

  it("using the expanded exception hard-caps the team at the first apron (row E)", () => {
    const v = checkHardCap(
      { apronSalaryAfter: 205_000_000, method: "expanded", outgoingCount: 1 },
      LEAGUE_2026_27,
    );
    expect(v.status).toBe("legal");
    expect(v.hardCapAfter).toBe("first");
  });

  it("aggregating hard-caps at the second apron (row H)", () => {
    const v = checkHardCap(
      { apronSalaryAfter: 205_000_000, method: "aggregated", outgoingCount: 2 },
      LEAGUE_2026_27,
    );
    expect(v.hardCapAfter).toBe("second");
  });

  it("paying cash hard-caps at the second apron (row I); a first-apron cap stays the tighter one", () => {
    expect(
      checkHardCap(
        { apronSalaryAfter: 190_000_000, method: "standard", outgoingCount: 1, payingCash: true },
        LEAGUE_2026_27,
      ).hardCapAfter,
    ).toBe("second");
    expect(
      checkHardCap(
        {
          hardCappedAt: "first",
          apronSalaryAfter: 190_000_000,
          method: "standard",
          outgoingCount: 1,
          payingCash: true,
        },
        LEAGUE_2026_27,
      ).hardCapAfter,
    ).toBe("first");
  });

  it("a simultaneous standard exception or cap room adds no hard cap", () => {
    expect(
      checkHardCap(
        { apronSalaryAfter: 215_000_000, method: "standard", outgoingCount: 1 },
        LEAGUE_2026_27,
      ).hardCapAfter,
    ).toBeUndefined();
    expect(
      checkHardCap(
        { apronSalaryAfter: 150_000_000, method: "room", outgoingCount: 0 },
        LEAGUE_2026_27,
      ).hardCapAfter,
    ).toBeUndefined();
  });
});

const team = (over: Partial<TradeTeam> = {}): TradeTeam => ({
  team: "EXA",
  teamSalaryBefore: 180_000_000,
  apronSalaryAfter: 195_000_000,
  phase: "regular_season",
  rosterBefore: 15,
  outgoing: [{ name: "Player One", salary: 10_000_000 }],
  incoming: [{ name: "Player Two", salary: 12_000_000 }],
  ...over,
});

describe("checkTrade: every check, one verdict per team", () => {
  it("a clean 1-for-1 is legal, with each part's verdict attached", () => {
    const [v] = checkTrade({ tradeDate: "2027-01-10", teams: [team()] }, LEAGUE_2026_27);
    expect(v!.status).toBe("legal");
    expect(v!.matching.status).toBe("legal");
    expect(v!.hardCapAfter).toBe("first");
  });

  it("a 1-for-1 that takes back less than it sends adds no hard cap (row E needs the expanded exception)", () => {
    const [v] = checkTrade(
      {
        tradeDate: "2027-01-10",
        teams: [
          team({
            teamSalaryBefore: 203_900_000,
            apronSalaryAfter: 203_600_000,
            outgoing: [{ name: "Player One", salary: 30_300_000 }],
            incoming: [{ name: "Player Two", salary: 30_000_000 }],
          }),
        ],
      },
      LEAGUE_2026_27,
    );
    expect(v!.status).toBe("legal");
    expect(v!.hardCapAfter).toBeUndefined();
  });

  it("fails when an outgoing player isn't tradable yet, naming him", () => {
    const [v] = checkTrade(
      {
        tradeDate: "2026-12-10",
        teams: [
          team({
            outgoing: [
              {
                name: "Player One",
                salary: 10_000_000,
                signing: { date: "2026-07-06", kind: "free_agent" },
              },
            ],
          }),
        ],
      },
      LEAGUE_2026_27,
    );
    expect(v!.status).toBe("not_legal");
    expect(v!.reasons.join(" ")).toContain("Player One");
  });

  it("worst result wins: not legal beats needs consent beats can't tell", () => {
    const [v] = checkTrade(
      {
        tradeDate: "2027-01-10",
        teams: [
          team({
            outgoing: [
              {
                name: "Player One",
                salary: 10_000_000,
                contract: { oneYear: true, wouldHaveBirdRights: true },
              },
            ],
            incoming: [{ name: "Player Two", salary: 30_000_000 }],
          }),
        ],
      },
      LEAGUE_2026_27,
    );
    expect(v!.status).toBe("not_legal");
  });

  it("needs consent when that's the only issue", () => {
    const [v] = checkTrade(
      {
        tradeDate: "2027-01-10",
        teams: [
          team({
            outgoing: [
              {
                name: "Player One",
                salary: 10_000_000,
                contract: { oneYear: true, wouldHaveBirdRights: true },
              },
            ],
          }),
        ],
      },
      LEAGUE_2026_27,
    );
    expect(v!.status).toBe("needs_consent");
  });

  it("a roster over 15 needs a roster move", () => {
    const [v] = checkTrade(
      {
        tradeDate: "2027-01-10",
        teams: [
          team({
            incoming: [
              { name: "Player Two", salary: 6_000_000 },
              { name: "Player Three", salary: 6_000_000 },
            ],
          }),
        ],
      },
      LEAGUE_2026_27,
    );
    expect(v!.status).toBe("needs_roster_move");
  });

  it("checks cash and hard caps together", () => {
    const [v] = checkTrade(
      {
        tradeDate: "2027-01-10",
        teams: [
          team({
            hardCappedAt: "first",
            apronSalaryAfter: 209_100_000,
            cash: { paying: 1_000_000 },
          }),
        ],
      },
      LEAGUE_2026_27,
    );
    expect(v!.status).toBe("not_legal");
    expect(v!.rules).toContain("Art. VII §2(e)(2)(i)");
  });
});
