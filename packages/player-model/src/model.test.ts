import { describe, expect, it } from "vitest";
import data from "../../../data/nba/player_seasons.json";
import {
  backtest,
  pooledBacktest,
  gameScore,
  leagueRates,
  project,
  type PlayerHistory,
  type SeasonLine,
} from "./index";

// docs/methods/nba-projections-plan.md: baselines first, weighted history pulled toward average,
// minutes projected separately, and the model has to beat last season to ship.

const players = data.players as PlayerHistory[];

const line = (season: number, minutes: number, pts: number, gp = 50): SeasonLine => ({
  season,
  gp,
  min: minutes,
  pts,
  reb: 0,
  oreb: 0,
  dreb: 0,
  ast: 0,
  stl: 0,
  blk: 0,
  tov: 0,
  pf: 0,
  fg3m: 0,
  fga: 0,
  fta: 0,
  fgm: 0,
  ftm: 0,
});

const flat = leagueRates([], []);
const avg = { ...flat, pts: 0.5 }; // league average: 18 points per 36

describe("gameScore (Hollinger)", () => {
  it("matches the formula on a box-score line", () => {
    // 20 pts on 8-15 FG, 3-4 FT, 2 OREB, 6 DREB, 5 AST, 1 STL, 1 BLK, 2 PF, 3 TOV
    const g = gameScore({
      pts: 20,
      fgm: 8,
      fga: 15,
      ftm: 3,
      fta: 4,
      oreb: 2,
      dreb: 6,
      reb: 8,
      ast: 5,
      stl: 1,
      blk: 1,
      pf: 2,
      tov: 3,
      fg3m: 1,
    });
    // 20 + 3.2 − 10.5 − 0.4 + 1.4 + 1.8 + 1 + 3.5 + 0.7 − 0.8 − 3 = 16.9
    expect(g).toBeCloseTo(16.9, 6);
  });
});

describe("project", () => {
  it("weights the latest season most (3-2-1)", () => {
    const up: PlayerHistory = {
      id: 1,
      name: "Up",
      position: "G",
      team: "",
      seasons: [line(2023, 1500, 500), line(2024, 1500, 750), line(2025, 1500, 1000)],
    };
    const p = project(up, 2026, avg)!;
    // Weighted per-minute = (3·1000 + 2·750 + 500 + 500·0.5) / (6·1500 + 500)
    expect(p.perGame.pts / p.mpg).toBeCloseTo((3000 + 1500 + 500 + 250) / 9500, 6);
    expect(p.seasonsUsed).toEqual([2025, 2024, 2023]);
  });

  it("pulls a small sample harder toward league average", () => {
    const rate = 1; // 36 per 36, far above the 18 average
    const small = project(
      { id: 1, name: "S", position: "", team: "", seasons: [line(2025, 100, 100 * rate, 5)] },
      2026,
      avg,
    )!;
    const big = project(
      { id: 2, name: "B", position: "", team: "", seasons: [line(2025, 2000, 2000 * rate)] },
      2026,
      avg,
    )!;
    expect(small.perGame.pts / small.mpg).toBeLessThan(big.perGame.pts / big.mpg);
    expect(big.perGame.pts / big.mpg).toBeGreaterThan(0.9);
  });

  it("projects minutes from minutes per game played, and games from games played", () => {
    const p = project(
      { id: 1, name: "M", position: "", team: "", seasons: [line(2025, 2000, 0, 80)] },
      2026,
      avg,
    )!;
    expect(p.mpg).toBe(25);
    expect(p.games).toBe(80);
  });

  it("takes minutes per game from his latest season: roles move faster than skill", () => {
    // 20 mpg two years ago, 32 last season. Backtested on 2016-17 to 2025-26, last season's
    // minutes beat the 3-2-1 average (miss 2.04 vs 2.10 Game Score; naive 2.05).
    const p = project(
      {
        id: 1,
        name: "R",
        position: "",
        team: "",
        seasons: [line(2024, 1600, 0, 80), line(2025, 2560, 0, 80)],
      },
      2026,
      avg,
    )!;
    expect(p.mpg).toBe(32);
  });

  it("returns nothing for a player with no minutes in the three prior seasons", () => {
    expect(
      project(
        { id: 1, name: "N", position: "", team: "", seasons: [line(2021, 900, 300)] },
        2026,
        avg,
      ),
    ).toBeUndefined();
  });
});

describe("backtest on real data (BallDontLie via NBA Analytics, regular seasons)", () => {
  it("projecting 2025-26 from the two seasons before beats last season's Game Score", () => {
    const b = backtest(players, 2025);
    expect(b.n).toBeGreaterThan(250);
    expect(b.modelMae).toBeLessThan(b.baselineMae);
    expect(b.p10).toBeLessThan(0);
    expect(b.p90).toBeGreaterThan(0);
    expect(b.errors).toHaveLength(b.n);
  });

  it("ranges set only from earlier seasons cover about 80% of the next season's misses", () => {
    // Rolling origin: for each season 2018-19 to 2025-26, pool the misses of every season from
    // 2016-17 up to the one before, then count how many of that season's misses land inside.
    const coverage = [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y) => {
      const prior = pooledBacktest(
        players,
        Array.from({ length: y - 2016 }, (_, i) => 2016 + i),
      );
      const test = backtest(players, y);
      return test.errors.filter((e) => e >= prior.p10 && e <= prior.p90).length / test.n;
    });
    const mean = coverage.reduce((a, b) => a + b, 0) / coverage.length;
    expect(mean).toBeGreaterThan(0.77);
    expect(mean).toBeLessThan(0.83);
    expect(Math.min(...coverage)).toBeGreaterThan(0.7);
  });
});
