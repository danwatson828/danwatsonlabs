import { describe, expect, it } from "vitest";
import data from "../../../data/nba/impact.json";
import { IMPACT_CHECK, pointsAdded } from "@/lib/impact";
import { EVERYONE } from "@/lib/league";
import { TARGET_SEASON } from "@/lib/players";

const ranked = EVERYONE.filter((c) => c.impact?.rank !== undefined);

describe("second opinion", () => {
  it("counts points over a −2 player for the minutes he plays", () => {
    expect(pointsAdded(3, 1, 36)).toBeCloseTo(4.5);
    expect(pointsAdded(-1, -1, 30)).toBe(0);
  });
  it("is for this season and covers the players who matter", () => {
    expect(data.season).toBe(TARGET_SEASON);
    const regulars = EVERYONE.filter((c) => c.team && c.soFar && c.soFar.gp * c.soFar.mpg >= 500);
    const missing = regulars.filter((c) => !c.impact);
    expect(missing.length / regulars.length).toBeLessThan(0.05);
  });
  it("ranks the same players both ways, 1 to n with no gaps", () => {
    const n = ranked.length;
    expect(n).toBeGreaterThan(200);
    const order = Array.from({ length: n }, (_, i) => i + 1);
    const sorted = (f: (c: (typeof ranked)[number]) => number) =>
      ranked.map(f).sort((a, b) => a - b);
    expect(sorted((c) => c.impact!.rank!)).toEqual(order);
    expect(sorted((c) => c.impact!.gsRank!)).toEqual(order);
  });
  it("is shown because it helped on past seasons", () => {
    expect(IMPACT_CHECK.all.high).toBeLessThan(0);
  });
});
