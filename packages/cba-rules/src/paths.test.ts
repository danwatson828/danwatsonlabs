import { describe, expect, it } from "vitest";
import { LEAGUE_2026_27 as L } from "./league";
import { capPaths } from "./paths";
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
});
