import { describe, expect, it } from "vitest";
import { bracket, gamesThatMatter, raceOverSeason, titleRace } from "@/lib/home";
import {
  BRACKET,
  FIXTURES,
  FORECAST,
  GAMES_THAT_MATTER,
  postseasonOf,
  SEASON,
  teamNow,
  TITLE_RACE,
} from "@/lib/season";

/**
 * The start screen shows the same forecast four ways (title odds, the race chart, the games
 * that matter, the bracket). These pin that the four agree with each other and with the
 * forecast, so a change to one can't quietly contradict another.
 */

describe("title odds", () => {
  it("add up to one title a season", () => {
    const total = titleRace().reduce((a, t) => a + t.title, 0);
    expect(total).toBeCloseTo(1, 6);
  });
});

describe("the race over the season", () => {
  it("ends on today's title odds, the ones in the headline", () => {
    const last = TITLE_RACE.dates.length - 1;
    for (const t of TITLE_RACE.teams) expect(t.title[last]).toBe(postseasonOf(t.code)!.title);
    expect(TITLE_RACE.replayed[last]).toBe(false);
  });

  it("runs from opening night to the morning after the last result, in order", () => {
    const { dates } = TITLE_RACE;
    expect(dates).toEqual(dates.toSorted());
    expect(new Set(dates).size).toBe(dates.length);
    expect(dates.at(-1)! > SEASON.asOf).toBe(true);
    for (const t of TITLE_RACE.teams) expect(t.title).toHaveLength(dates.length);
  });

  it("names a leader who leads today", () => {
    const r = raceOverSeason();
    const last = r.dates.length - 1;
    const best = Math.max(...r.lines.map((l) => l.title[last]!));
    expect(r.leader.title[last]).toBe(best);
  });
});

describe("the likeliest bracket", () => {
  it("seeds each conference's top 8 by forecast wins, 1-8, 4-5, 3-6, 2-7", () => {
    for (const c of BRACKET.conferences) {
      const top8 = FORECAST.teams
        .filter((t) => teamNow(t.code)!.conference === c.conference)
        .toSorted(
          (a, b) =>
            b.mean - a.mean || teamNow(b.code)!.strength.mean - teamNow(a.code)!.strength.mean,
        )
        .slice(0, 8)
        .map((t) => t.code);
      const first = c.rounds[0]!;
      expect(first.map((s) => [s.hiSeed, s.loSeed])).toEqual([
        [1, 8],
        [4, 5],
        [3, 6],
        [2, 7],
      ]);
      for (const s of first) {
        expect(s.hi).toBe(top8[s.hiSeed - 1]);
        expect(s.lo).toBe(top8[s.loSeed - 1]);
      }
    }
  });

  it("sends each series' favorite on, and the champion is the Finals winner", () => {
    const b = bracket();
    for (const c of b.conferences)
      for (const round of c.rounds)
        for (const s of round) expect(s.winner).toBe(s.p >= 0.5 ? s.hi : s.lo);
    expect(b.champion).toBe(b.finals.winner);
    expect(b.finalsP).toBeGreaterThanOrEqual(0.5);
  });
});

describe("games that matter", () => {
  const first = FIXTURES[0]![0];
  const week = new Date(`${first}T12:00:00Z`);
  week.setUTCDate(week.getUTCDate() + 6);
  const end = week.toISOString().slice(0, 10);

  it("are games still to play in the coming week, biggest first", () => {
    expect(GAMES_THAT_MATTER.length).toBeGreaterThan(0);
    for (const g of GAMES_THAT_MATTER) {
      expect(g.date >= first && g.date <= end).toBe(true);
      expect(FIXTURES.some(([d, h, a]) => d === g.date && h === g.home && a === g.away)).toBe(true);
    }
    const stakes = GAMES_THAT_MATTER.map((g) => g.stakes);
    expect(stakes).toEqual(stakes.toSorted((a, b) => b - a));
  });

  it("never make a win worse than a loss, and move at least what the two teams gain", () => {
    for (const g of gamesThatMatter(GAMES_THAT_MATTER.length)) {
      expect(g.top6.home.win).toBeGreaterThanOrEqual(g.top6.home.loss);
      expect(g.top6.away.win).toBeGreaterThanOrEqual(g.top6.away.loss);
      const own = g.top6.home.win - g.top6.home.loss + (g.top6.away.win - g.top6.away.loss);
      expect(g.stakes).toBeGreaterThanOrEqual(own / 2 - 1e-9);
    }
  });
});
