import { describe, expect, it } from "vitest";
import { booksOf, TEAMS } from "./league";
import { NEED_RANK, SKILLS, swapWins } from "./fit-player";
import { teamRoster, teamSkillRanks, winsAdded, winsHere } from "./team-fit";

/** docs/evals/team-fit-v0.md */
describe("player value to a team", () => {
  it("is never negative, and only the top eight add wins", () => {
    for (const { code } of TEAMS) {
      const roster = [...teamRoster(code)].sort((a, b) => b.gs - a.gs);
      roster.forEach((p, i) => {
        const w = winsHere(code, p.key);
        expect(w, p.key).toBeGreaterThanOrEqual(0);
        if (i >= 8) expect(w, p.key).toBe(0);
      });
      expect(winsHere(code, roster[0]!.key), code).toBeGreaterThan(0);
    }
  });

  it("gives the same player different value on different teams", () => {
    const jokic = booksOf("DEN").find((c) => c.name === "Nikola Jokic")!;
    const values = TEAMS.filter((t) => t.code !== "DEN").map((t) => winsAdded(t.code, jokic));
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(1);
  });
});

describe("team skills", () => {
  it("rank every team 1 to 30 in each skill", () => {
    const ranks = TEAMS.map((t) => teamSkillRanks(t.code));
    for (const k of SKILLS) {
      const xs = ranks.map((r) => r[k]).sort((a, b) => a - b);
      expect(xs[0], k).toBe(1);
      expect(xs.at(-1), k).toBeGreaterThanOrEqual(28);
      expect(xs.filter((x) => x >= NEED_RANK).length, k).toBeGreaterThanOrEqual(8);
    }
  });
});

it("a swap takes the player out of his old roster, whichever copy of his card it's given", () => {
  const rates = { perGs: 0.27, playerSd: 2, winsPerPoint: 2.7 };
  const roster = booksOf("DAL").filter((c) => !c.dead);
  const best = roster.toSorted((a, b) => (b.now ?? 0) - (a.now ?? 0))[0]!;
  const loss = swapWins(roster, [best], [], rates);
  expect(loss).toBeLessThan(0);
  expect(swapWins(roster, [{ ...best }], [], rates)).toBe(loss);
  expect(swapWins(roster, [{ ...best }], [best], rates)).toBeCloseTo(0, 10);
});
