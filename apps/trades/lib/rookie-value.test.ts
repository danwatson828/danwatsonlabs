import { LEAGUE_2026_27 as L, minimumSalary, rookieContract } from "@dwl/cba-rules";
import { draftValueCurve, slotGameScore, type HistoryPick } from "@dwl/player-model/draft";
import { ROOKIE_CHANGE_CARRIED, updatedGs } from "@dwl/player-model/fit";
import { expect, it } from "vitest";
import history from "../../../data/nba/draft_history.json";
import { dealWorth } from "@/lib/deal-worth";
import { booksOf, TEAMS } from "@/lib/league";
import { MARKET } from "@/lib/player-value";

/**
 * docs/evals/team-fit-v0.md, "Rookies": seasons 2 to 4 of the 2013-22 drafts, priced from the
 * 2003-12 drafts and each player's rookie season.
 */
const PICKS = history.picks as unknown as HistoryPick[];
const salary = (pick: number, year: number) =>
  pick <= 30 ? rookieContract(pick, L).salaries[year]! : minimumSalary(year, L);
const guaranteed = (pick: number, year: number) => pick <= 30 && year < 2;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

it("prices a rookie's later seasons better than his slot alone", () => {
  const train = PICKS.filter((p) => p.year <= 2012);
  const slot = slotGameScore(train, 0);
  const later = train.map((p) => ({
    ...p,
    seasons: p.seasons.map((s, y) => (y ? s : [0, 0])) as [number, number][],
  }));
  const curves = new Map<number, number[]>();
  const expected = (pick: number, change: number) => {
    const d = Math.round(change * 4) / 4;
    if (!curves.has(d))
      curves.set(
        d,
        draftValueCurve(later, {
          worth: (g) => MARKET.at(g + d),
          salary,
          guaranteed,
          starter: 10,
          rotation: 7,
        }).map((s) => s.surplus),
      );
    // The curve charges a first-rounder's rookie salary, which is already spent here.
    return curves.get(d)![pick - 1]! + (pick <= 30 ? salary(pick, 0) : 0);
  };
  const rows = PICKS.filter((p) => p.year > 2012 && p.seasons[0]![0] >= 20)
    .map((p) => {
      const [games, gs] = p.seasons[0]!;
      const start = slot[p.pick - 1]!;
      const change = updatedGs(start, gs, games) - start;
      const actual = p.seasons.reduce((sum, [g, score], y) => {
        if (!y) return sum;
        const net = (g > 0 ? MARKET.at(score) * Math.min(1, g / 82) : 0) - salary(p.pick, y);
        return sum + (guaranteed(p.pick, y) ? net : Math.max(0, net));
      }, 0);
      return {
        change,
        slotOnly: actual - expected(p.pick, 0),
        updated: actual - expected(p.pick, ROOKIE_CHANGE_CARRIED * change),
      };
    })
    .sort((a, b) => b.change - a.change);
  const miss = (k: "slotOnly" | "updated") => mean(rows.map((r) => Math.abs(r[k]))) / 1e6;
  const best = rows.slice(0, Math.floor(rows.length / 4));
  const low = (k: "slotOnly" | "updated") => mean(best.map((r) => r[k])) / 1e6;
  expect(rows.length).toBe(378);
  // $M. All rookies, then the quarter who most beat their slot.
  expect(miss("slotOnly")).toBeCloseTo(11.2, 0);
  expect(miss("updated")).toBeCloseTo(10.2, 0);
  expect(low("slotOnly")).toBeCloseTo(12.8, 0);
  expect(low("updated")).toBeCloseTo(-0.6, 0);
});

it("moves a rookie's contract value with his play", () => {
  const rookies = TEAMS.flatMap((t) => booksOf(t.code)).filter((c) => c.rookie && c.soFar);
  expect(rookies.length).toBeGreaterThan(10);
  for (const c of rookies)
    expect(Math.sign(dealWorth(c)! - c.rookie!.value), c.key).toBe(
      Math.sign(c.now! - c.rookie!.gs),
    );
});
