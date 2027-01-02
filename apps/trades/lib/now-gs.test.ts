import { describe, expect, it } from "vitest";
import { booksOf, EVERYONE, TEAMS } from "@/lib/league";
import { nowGs } from "@/lib/now-gs";

/** docs/evals/team-fit-v0.md, "This season's games" */
describe("current Game Score", () => {
  const cards = TEAMS.flatMap((t) => booksOf(t.code)).filter((c) => !c.dead);

  it("sits between the projection and this season, for everyone who has played", () => {
    const played = cards.filter((c) => c.soFar && (c.gs ?? c.rookie?.gs) !== undefined);
    expect(played.length).toBeGreaterThan(300);
    for (const c of played) {
      const start = (c.gs ?? c.rookie?.gs)!;
      expect(nowGs(c), c.key).toBeGreaterThanOrEqual(Math.min(start, c.soFar!.gs) - 1e-9);
      expect(nowGs(c), c.key).toBeLessThanOrEqual(Math.max(start, c.soFar!.gs) + 1e-9);
    }
  });

  it("counts rookies' games too", () => {
    const rookies = cards.filter((c) => c.rookie && (c.min ?? 0) > 300);
    expect(rookies.length).toBeGreaterThan(10);
    for (const c of rookies) expect(c.soFar?.gp, c.key).toBeGreaterThan(0);
  });

  it("ranks everyone once, best first, rookies who've played included", () => {
    expect(EVERYONE.some((c) => c.rookie)).toBe(true);
    expect(new Set(EVERYONE.map((c) => c.key)).size).toBe(EVERYONE.length);
    for (const [i, c] of EVERYONE.entries())
      if (i && c.now !== undefined) expect(c.now).toBeLessThanOrEqual(EVERYONE[i - 1]!.now!);
  });

  it("leaves the projection alone for someone who hasn't played", () => {
    for (const c of cards.filter((c) => !c.soFar))
      expect(nowGs(c), c.key).toBe(c.gs ?? c.rookie?.gs);
  });
});
