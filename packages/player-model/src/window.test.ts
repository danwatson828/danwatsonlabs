import { describe, expect, it } from "vitest";
import { tradeWindow } from "./window";

// docs/prd/front-office-workflows.md, "when to trade him": a player's trade value at the start
// of a season is the surplus (worth minus pay) left on his contract from then on. Options go
// the way their holder would choose: a player picks up his option only when he's overpaid, a
// team picks up its option (or keeps a non-guaranteed year) only when he's underpaid.

const M = 1_000_000;
const s = (season: string, worth: number, salary?: number, status?: string) => ({
  season,
  worth: worth * M,
  salary: salary === undefined ? undefined : salary * M,
  status: status as never,
});

describe("tradeWindow", () => {
  it("sums the surplus left from each season on", () => {
    const w = tradeWindow([s("2026-27", 30, 20), s("2027-28", 30, 20), s("2028-29", 30, 20)]);
    expect(w.bySeason.map((b) => b.remaining / M)).toEqual([30, 20, 10]);
  });

  it("peaks now when the surplus only runs down", () => {
    const w = tradeWindow([s("2026-27", 30, 20), s("2027-28", 25, 20)]);
    expect(w.peak.season).toBe("2026-27");
    expect(w.verdict).toBe("now");
  });

  it("peaks later when a cheap early year gives way to bigger surplus he hasn't reached yet", () => {
    // An improving player whose first season is a wash: value builds before it runs down.
    const w = tradeWindow([s("2026-27", 20, 30), s("2027-28", 40, 20), s("2028-29", 45, 20)]);
    expect(w.bySeason.map((b) => b.remaining / M)).toEqual([35, 45, 25]);
    expect(w.peak.season).toBe("2027-28");
    expect(w.verdict).toBe("later");
  });

  it("a player option only counts when it hurts the team", () => {
    const under = tradeWindow([s("2026-27", 30, 20), s("2027-28", 40, 20, "player")]);
    expect(under.bySeason[0]!.remaining / M).toBe(10); // he opts out of a bargain
    const over = tradeWindow([s("2026-27", 30, 20), s("2027-28", 10, 20, "player")]);
    expect(over.bySeason[0]!.remaining / M).toBe(0); // he opts in to an overpay
  });

  it("a team option or non-guaranteed year only counts when it helps the team", () => {
    const keep = tradeWindow([s("2026-27", 10, 10), s("2027-28", 30, 20, "team")]);
    expect(keep.bySeason[0]!.remaining / M).toBe(10);
    const drop = tradeWindow([s("2026-27", 10, 10), s("2027-28", 5, 20, "nonGuaranteed")]);
    expect(drop.bySeason[0]!.remaining / M).toBe(0);
  });

  it("stops at the end of the contract", () => {
    const w = tradeWindow([s("2026-27", 30, 20), s("2027-28", 30)]);
    expect(w.bySeason).toHaveLength(1);
  });

  it("calls a contract with no surplus left a salary to move, not an asset", () => {
    const w = tradeWindow([s("2026-27", 10, 30), s("2027-28", 10, 30)]);
    expect(w.verdict).toBe("negative");
    expect(w.peak.remaining).toBeLessThan(0);
  });

  it("with no contract seasons, says so", () => {
    expect(tradeWindow([s("2026-27", 30)]).verdict).toBe("no_contract");
  });
});
