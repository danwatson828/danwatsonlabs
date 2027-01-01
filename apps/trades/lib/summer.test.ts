import { describe, expect, it } from "vitest";
import { summerHold } from "@dwl/cba-rules";
import { TEAMS } from "@/lib/league";
import { summerOf } from "@/lib/summer";
import { isFreeAgent, isOut, planOf, preset, winsAgainstBack } from "@/lib/summer-plan";

describe("every team's summer", () => {
  const all = TEAMS.map((t) => {
    const d = summerOf(t.code);
    const run = (k: Parameters<typeof preset>[0]) => {
      const c = preset(k, d);
      const r = planOf(d, c);
      return { c, r, wins: winsAgainstBack(d, c, r) };
    };
    return { d, start: run("start"), back: run("back"), room: run("room") };
  });

  it("counts each player once: under contract, or a free agent, or let go", () => {
    for (const { d, start } of all) {
      const under = d.players.filter((p) => !isOut(p, start.c)).length;
      const free = d.players.filter((p) => isFreeAgent(p, start.c)).length;
      expect(start.r.holds.length, d.code).toBe(free);
      expect(start.r.players, d.code).toBe(under + d.picks.length);
    }
  });

  it("holds are what the contract says, never under the minimum", () => {
    for (const { d, start } of all)
      for (const h of start.r.holds) {
        const p = d.players.find((x) => x.key === h.name)!;
        expect(h.amount, h.name).toBe(
          summerHold({ ...p, priorSalary: p.last }, d.averageSalary, d.league),
        );
        expect(h.amount, h.name).toBeGreaterThan(1_000_000);
      }
  });

  it("nothing opens more room than letting everyone go", () => {
    for (const { d, start, back, room } of all) {
      expect(room.r.room, d.code).toBeGreaterThanOrEqual(start.r.room);
      expect(room.r.room, d.code).toBeGreaterThanOrEqual(back.r.room);
    }
  });

  it("bringing everyone back always works, and is the zero the wins are measured from", () => {
    for (const { d, back, room } of all) {
      expect(
        back.r.moves.every((m) => m.how),
        d.code,
      ).toBe(true);
      expect(back.wins, d.code).toBeCloseTo(0, 6);
      expect(room.wins, d.code).toBeLessThanOrEqual(0);
    }
  });
});
