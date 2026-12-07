import { describe, expect, it } from "vitest";
import type { PlayerHistory, SeasonLine } from "./model";
import {
  coverageOf,
  percentileOf,
  positionGroup,
  pooledMisses,
  shooting,
  statMisses,
  statRange,
} from "./stats";

const line = (season: number, over: Partial<SeasonLine> = {}): SeasonLine => ({
  season,
  gp: 50,
  min: 1500,
  pts: 750,
  reb: 250,
  oreb: 50,
  dreb: 200,
  ast: 150,
  stl: 50,
  blk: 25,
  tov: 100,
  pf: 100,
  fg3m: 75,
  fga: 600,
  fta: 150,
  fgm: 280,
  ftm: 115,
  ...over,
});

const player = (id: number, seasons: SeasonLine[]): PlayerHistory => ({
  id,
  name: `P${id}`,
  position: "G",
  team: "BOS",
  seasons,
});

describe("shooting", () => {
  // Basketball-Reference glossary: TS% = PTS / (2 × (FGA + 0.44 × FTA)); eFG% = (FG + 0.5 × 3P) / FGA.
  it("computes true shooting and effective field goal percentage", () => {
    const s = shooting({ pts: 750, fgm: 280, fga: 600, fg3m: 75, fg3a: 200, ftm: 115, fta: 150 });
    expect(s.tsPct).toBeCloseTo(750 / (2 * (600 + 0.44 * 150)), 10);
    expect(s.efgPct).toBeCloseTo((280 + 0.5 * 75) / 600, 10);
    expect(s.fg3Pct).toBeCloseTo(75 / 200, 10);
    expect(s.ftPct).toBeCloseTo(115 / 150, 10);
    expect(s.fg3aRate).toBeCloseTo(200 / 600, 10);
    expect(s.ftRate).toBeCloseTo(150 / 600, 10);
  });

  it("leaves a percentage out when he took no attempts", () => {
    const s = shooting({ pts: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0 });
    expect(s.tsPct).toBeUndefined();
    expect(s.fg3Pct).toBeUndefined();
  });
});

describe("percentileOf", () => {
  it("is the share of the pool below the value, ties counted half", () => {
    expect(percentileOf(5, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(45);
    expect(percentileOf(11, [1, 2, 3])).toBe(100);
    expect(percentileOf(0, [1, 2, 3])).toBe(0);
  });

  it("is undefined against an empty pool", () => {
    expect(percentileOf(1, [])).toBeUndefined();
  });
});

describe("positionGroup", () => {
  it("groups listed positions by their first letter", () => {
    expect(positionGroup("G")).toBe("G");
    expect(positionGroup("G-F")).toBe("G");
    expect(positionGroup("F-C")).toBe("F");
    expect(positionGroup("C")).toBe("C");
    expect(positionGroup("")).toBeUndefined();
  });
});

describe("statMisses", () => {
  it("scales each per-game miss by the square root of the projection", () => {
    // One player, the same line three years running, is the whole league: the projection
    // equals his line, 15 points a game. Then he scores 30.
    const p = player(1, [line(2021), line(2022), line(2023), line(2024, { pts: 1500 })]);
    const misses = statMisses([p], 2024);
    expect(misses.pts).toHaveLength(1);
    expect(misses.pts[0]).toBeCloseTo((30 - 15) / Math.sqrt(15 + 1), 6);
    expect(misses.ast[0]).toBeCloseTo(0, 6);
    expect(misses.mpg[0]).toBeCloseTo(0, 6);
  });

  it("skips players under the minutes floor or with no prior season", () => {
    const short = player(1, [line(2023), line(2024, { min: 100 })]);
    const rookie = player(2, [line(2024)]);
    expect(statMisses([short, rookie], 2024).pts).toHaveLength(0);
  });
});

describe("pooledMisses", () => {
  it("joins the misses from every season listed", () => {
    const ps = [1, 2, 3].map((id) =>
      player(
        id,
        [2019, 2020, 2021, 2022, 2023].map((y) => line(y, { pts: 700 + id * 10 + y })),
      ),
    );
    const pooled = pooledMisses(ps, [2022, 2023]);
    expect(pooled.pts).toHaveLength(6);
  });
});

describe("statRange", () => {
  it("puts the 10th and 90th percentile miss around the projection, never below zero", () => {
    const zs = Array.from({ length: 101 }, (_, i) => (i - 50) / 25); // −2 … +2
    const r = statRange(15, zs);
    expect(r.low).toBeCloseTo(15 - 1.6 * 4, 6);
    expect(r.high).toBeCloseTo(15 + 1.6 * 4, 6);
    expect(statRange(0.5, zs).low).toBe(0);
  });
});

describe("coverageOf", () => {
  it("is the share of misses inside the range", () => {
    expect(coverageOf([-3, -1, 0, 1, 3], -2, 2)).toBeCloseTo(0.6, 10);
    expect(coverageOf([], -1, 1)).toBeUndefined();
  });
});
