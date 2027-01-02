import { describe, expect, it } from "vitest";
import {
  rankAmong,
  roleOn,
  SKILLS,
  teamSkills,
  spreadAfter,
  updatedAhead,
  updatedGs,
  updatedSkills,
  winsWithTeam,
  type FitPlayer,
  type Skills,
} from "./fit";
import { rotationShift } from "./season";

const flat = (v: number) => Object.fromEntries(SKILLS.map((k) => [k, v])) as Skills;
const player = (key: string, gs: number, group = "G", mpg = 20, z = 0): FitPlayer => ({
  key,
  gs,
  group,
  mpg,
  skills: flat(z),
});
// docs/evals/season-sim-v1.md, "Trades": strength is the top-8 sum times points per Game Score.
const opts = { perGs: 0.25, winsPerPoint: 2.5 };
const deep = [20, 15, 14, 13, 12, 11, 10, 10, 10, 9].map((gs, i) => player(`d${i}`, gs));
const thin = [20, 15, 9, 8, 7, 6, 5, 4, 1, 0].map((gs, i) => player(`t${i}`, gs));

describe("winsWithTeam", () => {
  it("is his projection over the ninth man's, in wins", () => {
    expect(winsWithTeam(deep, "d0", opts)).toBeCloseTo((20 - 10) * 0.25 * 2.5);
  });
  it("is worth more on a thin team than a deep one for the same player", () => {
    expect(winsWithTeam(thin, "t0", opts)).toBeGreaterThan(winsWithTeam(deep, "d0", opts));
  });
  it("is zero for someone outside the top eight", () => {
    expect(winsWithTeam(deep, "d9", opts)).toBe(0);
  });
  it("matches the strength change the trade simulation uses", () => {
    const shift = rotationShift(
      deep,
      deep.filter((p) => p.key !== "d2"),
      { perGs: 0.25, playerSd: 3 },
    );
    expect(winsWithTeam(deep, "d2", opts)).toBeCloseTo(-shift.mean * 2.5);
  });
});

describe("roleOn", () => {
  const mixed = [player("a", 20, "G"), player("b", 15, "C"), player("c", 12, "G")];
  it("ranks him on the team and at his position", () => {
    expect(roleOn(mixed, "c")).toEqual({ rank: 3, inRotation: true, groupRank: 2, groupSize: 2 });
  });
  it("is undefined when he isn't on the roster", () => {
    expect(roleOn(mixed, "x")).toBeUndefined();
  });
});

describe("teamSkills", () => {
  it("weights by minutes and counts only the top eight", () => {
    const r = [player("a", 20, "G", 30, 1), player("b", 10, "G", 10, -1)];
    expect(teamSkills(r)!.ast).toBeCloseTo(0.5);
    expect(teamSkills([...deep, player("bench", 1, "G", 40, 9)])!.blk).toBe(0);
  });
  it("skips players with no history to read skills from", () => {
    expect(teamSkills([{ key: "rookie", gs: 10 }])).toBeUndefined();
  });
});

describe("updatedGs: the projection counts as 8 games (docs/evals/team-fit-v0.md)", () => {
  it("is the projection before he plays, and halfway after 8 games", () => {
    expect(updatedGs(10, 0, 0)).toBe(10);
    expect(updatedGs(10, 20, 8)).toBe(15);
  });
  it("is mostly this season by 32 games", () => {
    expect(updatedGs(10, 20, 32)).toBe(18);
  });
});

describe("spreadAfter (docs/evals/team-fit-v0.md, This season's games)", () => {
  it("narrows as he plays, and never widens the projection's own spread", () => {
    expect([0, 5, 10, 20, 60].map((n) => spreadAfter(n, 2.3))).toEqual([
      2.3, 2.26, 2.15, 2.05, 2.05,
    ]);
    expect(spreadAfter(5, 2)).toBe(2);
  });
});

describe("updatedSkills (docs/evals/team-fit-v0.md, Skills this season)", () => {
  const all = (x: number) => Object.fromEntries(SKILLS.map((k) => [k, x])) as Skills;
  it("moves passing faster than steals", () => {
    const s = updatedSkills(all(0), all(1), 24);
    expect(s.ast).toBeCloseTo(24 / 36, 10);
    expect(s.dreb).toBeCloseTo(0.5, 10);
    expect(s.stl).toBeCloseTo(24 / 88, 10);
  });
  it("is the past before he plays", () => {
    expect(updatedSkills(all(2), all(9), 0)).toEqual(all(2));
  });
});

describe("updatedAhead: 70% of a change this season carries forward", () => {
  it("moves this season in full and later ones by 70%", () => {
    // 8 games of 20 on a projection of 10: up 5 now, 3.5 after.
    expect(updatedAhead([10, 9, 8], { gs: 20, gp: 8 })).toEqual([15, 12.5, 11.5]);
  });
  it("changes nothing before he plays", () => {
    expect(updatedAhead([10, 9])).toEqual([10, 9]);
  });
});

it("ranks 1 for the best", () => {
  expect(rankAmong(3, [1, 2])).toBe(1);
  expect(rankAmong(1.5, [1, 2])).toBe(2);
});
