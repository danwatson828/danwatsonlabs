import { describe, expect, it } from "vitest";
import { rotationLoss } from "@dwl/player-model/season";
import { booksOf, TEAMS } from "@/lib/league";
import { rookieGameScore, TARGET_SEASON } from "@/lib/players";
import { ABSENCE_CHECK, ABSENCE_COST, ABSENCES, BOOKS, FIXTURES } from "@/lib/season";

/**
 * The forecast's injuries and rookies (docs/evals/season-sim-v1.md, items 6 and 7): what the
 * lab says about them stays true of what the code does.
 */

describe("who's out now", () => {
  it("charges each team for everyone out together, at the fitted cost", () => {
    const byTeam = new Map<string, typeof ABSENCES>();
    for (const a of ABSENCES) byTeam.set(a.code, [...(byTeam.get(a.code) ?? []), a]);
    expect(byTeam.size).toBeGreaterThan(0);
    for (const [code, rows] of byTeam) {
      // On the first day, everyone listed is still out: the steps add up to the joint loss.
      const loss = rotationLoss(BOOKS.get(code)!, new Set(rows.map((r) => r.key)));
      const total = rows.reduce((a, r) => a + r.delta, 0);
      expect(total).toBeCloseTo(-ABSENCE_COST.perGs * loss, 9);
    }
  });

  it("only counts players still out when the next games are played", () => {
    const first = FIXTURES[0]![0];
    for (const a of ABSENCES) {
      expect(a.until > first).toBe(true);
      expect(a.delta).toBeLessThanOrEqual(0);
      expect(["Out", "Suspension"]).toContain(a.status);
    }
  });
});

describe("the injury cost, checked", () => {
  it("is fitted on many games and is about what the trade slope says", () => {
    expect(ABSENCE_COST.n).toBeGreaterThan(5000);
    expect(ABSENCE_COST.perGs).toBeGreaterThan(0.15);
    expect(ABSENCE_COST.perGs).toBeLessThan(0.35);
    expect(ABSENCE_COST.se).toBeLessThan(0.03);
  });

  it("uses for each replayed season only the games before it", () => {
    const ns = ABSENCE_CHECK.costs.map((c) => c.n);
    expect(ns).toEqual(ns.toSorted((a, b) => a - b));
    expect(ns.at(-1)!).toBeLessThan(ABSENCE_COST.n);
  });

  it("makes game calls better at every point, and full-strength ratings add nothing", () => {
    for (const c of ABSENCE_CHECK.byCut) {
      const [before, sat, full] = c.brier as [number, number, number];
      expect(sat).toBeLessThan(before);
      expect(Math.abs(full - sat)).toBeLessThan(0.002);
    }
  });

  it("finds that teams that lose players keep losing them", () => {
    expect(ABSENCE_CHECK.persistence.r).toBeGreaterThan(0.3);
  });
});

describe("rookies", () => {
  const cards = TEAMS.flatMap((t) => booksOf(t.code)).filter((c) => !c.dead);
  const rookies = cards.filter((c) => c.rookie);

  it("count for their draft slot's rookie average, and only without a projection", () => {
    expect(rookies.length).toBeGreaterThan(10);
    for (const c of rookies) {
      expect(c.gs).toBeUndefined();
      expect(c.rookie!.pick).toBeGreaterThanOrEqual(1);
      expect(c.rookie!.pick).toBeLessThanOrEqual(c.rookie!.from === "draft" ? 60 : 30);
      expect(c.rookie!.gs).toBe(rookieGameScore(c.rookie!.pick, TARGET_SEASON));
    }
  });

  it("read a slot from the contract only for a rookie-scale deal signed this season", () => {
    for (const c of rookies.filter((r) => r.rookie!.from === "contract")) {
      expect(c.rookie!.year).toBe(TARGET_SEASON);
      expect(c.years.slice(0, 3).map((y) => y.status)).toEqual([
        "guaranteed",
        "guaranteed",
        "team",
      ]);
    }
  });

  it("go higher at earlier picks", () => {
    expect(rookieGameScore(1, TARGET_SEASON)!).toBeGreaterThan(rookieGameScore(10, TARGET_SEASON)!);
    expect(rookieGameScore(10, TARGET_SEASON)!).toBeGreaterThan(
      rookieGameScore(30, TARGET_SEASON)!,
    );
  });
});
