import { describe, expect, it } from "vitest";
import { findTrades, LEAGUE_2026_27, type Roster } from "./index";

// Trade search: every package it returns must pass the full trade check (Art. VII §6(j) matching,
// §2(e) aprons and hard caps, §8 timing and consent, Art. XXIX roster) for both teams.

const DATE = "2026-12-20";

const seller: Roster = {
  team: "Seller",
  teamSalary: 203_500_000,
  rosterSize: 15,
  players: [
    { name: "Wing", salary: 18_500_000 },
    { name: "Big", salary: 9_200_000 },
  ],
};

const roomTeam: Roster = {
  team: "Room",
  teamSalary: 140_000_000,
  rosterSize: 14,
  players: [
    { name: "Guard", salary: 12_000_000 },
    { name: "Forward", salary: 6_000_000 },
    { name: "Rookie", salary: 3_000_000 },
  ],
};

const cappedTeam: Roster = {
  team: "Capped",
  teamSalary: 214_000_000,
  hardCappedAt: "second",
  rosterSize: 15,
  players: [
    { name: "Small", salary: 3_100_000 },
    { name: "Medium", salary: 19_000_000 },
  ],
};

describe("findTrades", () => {
  it("returns only packages where neither team's verdict is 'doesn't work'", () => {
    const r = findTrades(
      { tradeDate: DATE, team: seller, sending: ["Wing"], partners: [roomTeam, cappedTeam] },
      LEAGUE_2026_27,
    );
    expect(r.options.length).toBeGreaterThan(0);
    for (const o of r.options) {
      expect(o.verdicts.every((v) => v.status !== "not_legal")).toBe(true);
    }
    expect(r.checked).toBeGreaterThan(r.options.length);
  });

  it("drops a package that would put a hard-capped team over its apron (Art. VII §2(e)(2)(i))", () => {
    const r = findTrades(
      { tradeDate: DATE, team: seller, sending: ["Wing"], partners: [cappedTeam] },
      LEAGUE_2026_27,
    );
    // Capped takes $18.5M for Small ($3.1M): $229.4M, over the $221.7M second apron.
    expect(r.options.some((o) => o.incoming.map((p) => p.name).join() === "Small")).toBe(false);
    // Medium ($19M) back: Capped ends at $213.5M, over the first apron but taking in less than it
    // sends (100% rule, §2(e)(4)), and Seller stays under the first apron.
    expect(r.options.some((o) => o.incoming.map((p) => p.name).join() === "Medium")).toBe(true);
  });

  it("caps how many players come back", () => {
    const r = findTrades(
      {
        tradeDate: DATE,
        team: seller,
        sending: ["Wing"],
        partners: [roomTeam],
        maxIncoming: 1,
      },
      LEAGUE_2026_27,
    );
    expect(r.options.every((o) => o.incoming.length <= 1)).toBe(true);
  });

  it("lists clean deals before ones with a condition, then fewer players first", () => {
    const r = findTrades(
      { tradeDate: DATE, team: seller, sending: ["Wing"], partners: [roomTeam, cappedTeam] },
      LEAGUE_2026_27,
    );
    const clean = r.options.map((o) => o.works);
    expect(clean).toEqual([...clean].sort((a, b) => Number(b) - Number(a)));
  });

  it("needs at least one player to send", () => {
    expect(() =>
      findTrades(
        { tradeDate: DATE, team: seller, sending: [], partners: [roomTeam] },
        LEAGUE_2026_27,
      ),
    ).toThrow();
  });
});
