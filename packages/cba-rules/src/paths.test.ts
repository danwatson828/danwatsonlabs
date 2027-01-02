import { describe, expect, it } from "vitest";
import { LEAGUE_2026_27 as L } from "./league";
import { capPaths, seasonPoint } from "./paths";
import type { ScenarioPlayer } from "./scenario";

// docs/cba/scenarios.md SC7.

const M = 1_000_000;
const one = (
  name: string,
  salary: number,
  status: ScenarioPlayer["seasons"][number]["status"] = "guaranteed",
  more = 0,
): ScenarioPlayer => ({
  name,
  seasons: [
    { season: "2026-27", salary: salary * M, status },
    ...Array.from({ length: more }, (_, i) => ({
      season: `${2027 + i}-${String(28 + i)}`,
      salary: salary * M,
      status: "guaranteed" as const,
    })),
  ],
});

// Filler so the team sits a known amount over the tax ($200,428,000).
const base = (overTax: number, extra: ScenarioPlayer[]) => {
  const used = extra.reduce((a, p) => a + p.seasons[0]!.salary, 0);
  return [...extra, one("Core", (L.taxLevel + overTax * M - used) / M)];
};

describe("capPaths", () => {
  it("ranks a cheap team option that clears the line ahead of a costly trade", () => {
    const team = base(20, [one("Opt", 25, "team"), one("Star", 30)]);
    const r = capPaths(team, "tax", L, { valueLost: { Opt: 5 * M, Star: 20 * M, Core: 100 * M } });
    expect(r.over).toBeCloseTo(20 * M, -2);
    const first = r.moves[0]!;
    expect(first.label).toMatch(/Decline Opt's team option/);
    expect(first.saves).toBe(25 * M);
    expect(first.clears).toBe(true);
    expect(r.moves.findIndex((m) => m.player === "Star")).toBeGreaterThan(0);
  });

  it("waiving a non-guaranteed season saves it all", () => {
    const team = base(3, [one("NG", 4, "nonGuaranteed")]);
    const m = capPaths(team, "tax", L).moves.find((x) => x.player === "NG")!;
    expect(m.kind).toBe("waive");
    expect(m.saves).toBe(4 * M);
  });

  it("stretching saves the season's salary minus its stretched charge", () => {
    const team = base(5, [one("Long", 10, "guaranteed", 1)]); // $10M × 2 → $4M a year over 5
    const m = capPaths(team, "tax", L).moves.find(
      (x) => x.kind === "stretch" && x.player === "Long",
    )!;
    expect(m.saves).toBe(6 * M);
  });

  it("says a dump trade needs a team with room", () => {
    const team = base(5, [one("Mid", 12)]);
    const m = capPaths(team, "tax", L).moves.find((x) => x.kind === "dump" && x.player === "Mid")!;
    expect(m.saves).toBe(12 * M);
    expect(m.note).toMatch(/cap room or a trade exception/);
  });

  it("when no single move is enough, plans the cheapest value per dollar first", () => {
    // Core is dead money here, so it can't be moved: only A and B can.
    const team = base(40, [one("A", 25, "guaranteed"), one("B", 25, "guaranteed")]).map((p) =>
      p.name === "Core"
        ? { ...p, seasons: p.seasons.map((s) => ({ ...s, status: "dead" as const })) }
        : p,
    );
    const r = capPaths(team, "tax", L, { valueLost: { A: 10 * M, B: 1 * M, Core: 999 * M } });
    expect(r.moves.some((m) => m.clears)).toBe(false);
    expect(r.plan.map((m) => m.player)).toEqual(["B", "A"]);
    expect(r.plan.at(-1)!.clears).toBe(true);
  });

  it("under the line already: nothing to do", () => {
    const r = capPaths([one("X", 100)], "tax", L);
    expect(r.over).toBe(0);
    expect(r.moves).toEqual([]);
    expect(r.plan).toEqual([]);
  });

  // Once the season starts: docs/cba/scenarios.md SC7, "During the season".
  describe("during the season", () => {
    const midseason = { payLeft: 0.6, trades: true };

    it("a stretch saves nothing this season: only later seasons spread (S2)", () => {
      const team = base(5, [one("Long", 10, "guaranteed", 2)]);
      const r = capPaths(team, "tax", L, { inSeason: midseason });
      expect(r.moves.some((m) => m.kind === "stretch")).toBe(false);
    });

    it("this season's option was already picked up, so it can't be declined", () => {
      const team = base(5, [one("Opt", 25, "team")]);
      const r = capPaths(team, "tax", L, { inSeason: midseason });
      expect(r.moves.some((m) => m.kind === "decline")).toBe(false);
      // He's a traded salary like any other.
      expect(r.moves.find((m) => m.player === "Opt")!.kind).toBe("dump");
    });

    it("waiving a non-guaranteed player saves only the pay he hasn't earned (contract ¶16)", () => {
      const team = base(1, [one("NG", 4, "nonGuaranteed")]);
      const m = capPaths(team, "tax", L, { inSeason: midseason }).moves.find(
        (x) => x.kind === "waive",
      )!;
      expect(m.saves).toBe(2.4 * M);
      expect(m.after).toBeCloseTo(L.taxLevel + 1 * M - 2.4 * M, 0);
      expect(m.clears).toBe(true);
    });

    it("from Jan 10 his full season is owed, so a waiver saves nothing", () => {
      const team = base(1, [one("NG", 4, "nonGuaranteed")]);
      const r = capPaths(team, "tax", L, { inSeason: { payLeft: 0, trades: true } });
      expect(r.moves.some((m) => m.kind === "waive")).toBe(false);
    });

    it("a trade still moves the whole season's salary (Art. VII §4(c)), until the deadline", () => {
      const team = base(5, [one("Mid", 12)]);
      const open = capPaths(team, "tax", L, { inSeason: midseason });
      expect(open.moves.find((m) => m.player === "Mid")!.saves).toBe(12 * M);
      const closed = capPaths(team, "tax", L, { inSeason: { payLeft: 0, trades: false } });
      expect(closed.moves).toEqual([]);
      expect(closed.plan).toEqual([]);
    });

    it("plans add up what each move really saves", () => {
      const team = base(10, [one("A", 10, "nonGuaranteed"), one("B", 12, "nonGuaranteed")]);
      const r = capPaths(team, "tax", L, { inSeason: { payLeft: 0.6, trades: false } });
      expect(r.plan).toHaveLength(2);
      expect(r.plan.at(-1)!.after).toBeCloseTo(L.taxLevel + 10 * M - 6 * M - 7.2 * M, 0);
      expect(r.plan.at(-1)!.clears).toBe(true);
    });
  });
});

describe("seasonPoint", () => {
  it("is the offseason until Aug 31", () => {
    expect(seasonPoint("2026-08-31")).toBeUndefined();
  });

  it("nothing is earned before opening night", () => {
    expect(seasonPoint("2026-10-01")).toEqual({ payLeft: 1, trades: true });
  });

  it("counts a waiver today as done two days later: Jan 1 leaves 99 of 174 days", () => {
    expect(seasonPoint("2027-01-01")!.payLeft).toBeCloseTo(99 / 174, 6);
  });

  it("is too late to clear waivers by Jan 10 from Jan 8", () => {
    expect(seasonPoint("2027-01-07")!.payLeft).toBeGreaterThan(0);
    expect(seasonPoint("2027-01-08")!.payLeft).toBe(0);
  });

  it("closes trades after the deadline", () => {
    expect(seasonPoint("2027-02-11")!.trades).toBe(true);
    expect(seasonPoint("2027-02-12")!.trades).toBe(false);
  });
});
