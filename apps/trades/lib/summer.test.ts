import { describe, expect, it } from "vitest";
import { summerHold } from "@dwl/cba-rules";
import { TEAMS } from "@/lib/league";
import { summerOf } from "@/lib/summer";
import {
  afterOf,
  fromQuery,
  toQuery,
  isFreeAgent,
  isOut,
  planOf,
  preset,
  winsAgainstBack,
} from "@/lib/summer-plan";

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

describe("the season after", () => {
  it("counts every player who stays once: signed for it, or up that summer", () => {
    for (const t of TEAMS) {
      const d = summerOf(t.code);
      for (const kind of ["start", "back", "room"] as const) {
        const c = preset(kind, d);
        const r = planOf(d, c);
        const after = afterOf(d, c, r);
        const stays = d.players.filter((p) => !isOut(p, c)).length;
        const signed = r.moves.filter((m) => m.how).length;
        const kept = after.players - d.picks.length;
        expect(kept + after.ending.length, d.code).toBe(stays + signed);
        expect(after.payroll, d.code).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("re-signing a player costs the season after too", () => {
    const d = summerOf("CHI");
    const back = preset("back", d);
    const start = preset("start", d);
    expect(afterOf(d, back, planOf(d, back)).payroll).toBeGreaterThan(
      afterOf(d, start, planOf(d, start)).payroll,
    );
  });
});

describe("a plan in a link", () => {
  const d = summerOf("CHI");
  const read = (q: URLSearchParams) => fromQuery(new URLSearchParams(q.toString()), d);

  it("comes back the same", () => {
    for (const from of ["start", "back", "room"] as const) {
      const choices = preset(from, d);
      expect(read(toQuery(from, choices, d))).toEqual({ from, edited: false, choices });
      const free = d.players.filter((p) => isFreeAgent(p, choices));
      choices.own[free[0]!.key] = { plan: "sign", salary: 12_345_678, bird: "early" };
      choices.signings.push({ key: d.market[0]!.key, salary: 9_000_000 });
      const back = read(toQuery(from, choices, d));
      expect(back).toEqual({ from, edited: true, choices });
      expect(planOf(d, back.choices)).toEqual(planOf(d, choices));
    }
  });

  it("ignores what it can't use", () => {
    const q = new URLSearchParams("from=toString&own=Nobody~1~s~5~f&add=Nobody~5&add=~");
    const key = d.market[0]!.key;
    q.append("add", `${key}~-5`);
    q.append("add", `${key}~1e99`);
    expect(read(q)).toEqual({ from: "start", edited: false, choices: preset("start", d) });
    const twice = new URLSearchParams([
      ["add", `${key}~5000000`],
      ["add", `${key}~6000000`],
    ]);
    expect(read(twice).choices.signings).toEqual([{ key, salary: 5_000_000 }]);
  });
});
