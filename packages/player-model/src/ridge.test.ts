import { describe, expect, it } from "vitest";
import drafts from "../../../data/nba/draft_history.json";
import data from "../../../data/nba/player_seasons.json";
import { leagueRates, type PlayerHistory } from "./model";
import {
  careers,
  fitRidge,
  pooledRidgeBacktest,
  predictRidge,
  ridgeBacktest,
  ridgeFeatures,
  ridgeRows,
} from "./ridge";

// docs/evals/model-bakeoff.md: ridge on 47 inputs, alpha 10, fitted on 500+ minute seasons and
// scored rolling origin. The reference numbers are pipelines/models (scikit-learn), so the app
// ships the model the bake-off measured.

const players = data.players as PlayerHistory[];
const careerOf = careers(
  players,
  drafts.picks as { id: number | null; year: number; pick: number }[],
);
/** The data's first season: rows start the season after, as the app's. */
const FROM = Math.min(...players.flatMap((p) => p.seasons.map((s) => s.season)));
const rows = ridgeRows(
  players,
  Array.from({ length: 2025 - FROM }, (_, i) => FROM + 1 + i),
  careerOf,
  FROM,
);

// pipelines: Ridge(alpha=10) behind StandardScaler, trained on every season before the test.
const SKLEARN: Record<number, { n: number; mae: number }> = {
  2004: { n: 298, mae: 1.964 },
  2005: { n: 291, mae: 1.9571 },
  2006: { n: 289, mae: 1.8949 },
  2007: { n: 290, mae: 1.8302 },
  2008: { n: 286, mae: 1.7203 },
  2009: { n: 286, mae: 1.7894 },
  2010: { n: 300, mae: 1.8811 },
  2011: { n: 291, mae: 1.7236 },
  2012: { n: 298, mae: 1.6665 },
  2013: { n: 304, mae: 1.8531 },
  2014: { n: 324, mae: 1.5736 },
  2015: { n: 314, mae: 1.687 },
  2016: { n: 310, mae: 1.765 },
  2017: { n: 300, mae: 1.7818 },
  2018: { n: 322, mae: 1.7105 },
  2019: { n: 304, mae: 1.8683 },
  2020: { n: 325, mae: 1.8999 },
  2021: { n: 329, mae: 1.7362 },
  2022: { n: 327, mae: 1.7556 },
  2023: { n: 322, mae: 1.7236 },
  2024: { n: 330, mae: 1.6755 },
  2025: { n: 335, mae: 1.987 },
};

describe("fitRidge", () => {
  const X = [
    [1, 2],
    [2, 1],
    [3, 5],
    [4, 3],
    [5, 8],
    [6, 2],
  ];
  const y = X.map(([a, b]) => 1 + 2 * a! - b!);

  it("is least squares at alpha 0", () => {
    const fit = fitRidge(X, y, 0);
    for (const [i, x] of X.entries()) expect(predictRidge(fit, x)).toBeCloseTo(y[i]!, 9);
    expect(fit.coef[0]! / fit.scales[0]!).toBeCloseTo(2, 9);
    expect(fit.coef[1]! / fit.scales[1]!).toBeCloseTo(-1, 9);
  });

  it("shrinks toward the mean as alpha grows", () => {
    const small = fitRidge(X, y, 1);
    const big = fitRidge(X, y, 1e6);
    expect(Math.abs(big.coef[0]!)).toBeLessThan(Math.abs(small.coef[0]!));
    expect(predictRidge(big, [10, 0])).toBeCloseTo(big.intercept, 2);
  });

  it("gives a constant input no weight instead of dividing by zero", () => {
    const fit = fitRidge(
      X.map((x) => [...x, 1]),
      y,
      0.1,
    );
    expect(fit.coef[2]).toBeCloseTo(0, 12);
    expect(Number.isFinite(predictRidge(fit, [3, 3, 1]))).toBe(true);
  });

  // scikit-learn's StandardScaler (_is_constant_feature): a variance inside the rounding error of
  // the two-pass algorithm (Chan, Golub & LeVeque 1983) is a constant. The mean of 61 over these
  // rows comes out a hair off, so the variance isn't exactly zero; it must still count as none.
  // Seen for real: no draft slots in the 2002-03 rows (all 61), then a No. 1 pick in 2004.
  it("gives an input constant up to rounding no weight either", () => {
    const rows = Array.from({ length: 637 }, (_, i) => [i % 7, (i * 13) % 11, 61]);
    const ys = rows.map(([a, b], i) => 2 * a! - b! + ((i * 7919) % 10) / 10);
    const fit = fitRidge(rows, ys, 10);
    expect(fit.scales[2]).toBe(1);
    expect(predictRidge(fit, [3, 4, 1])).toBeCloseTo(predictRidge(fit, [3, 4, 61]), 9);
  });
});

describe("ridgeFeatures", () => {
  it("matches the pipeline's inputs for LeBron James, 2020-21", () => {
    const p = players.find((x) => x.id === 237)!;
    const league = leagueRates(players, [2019, 2018, 2017]);
    const f = ridgeFeatures(p, 2020, league, careerOf.get(237), FROM)!;
    const py = {
      production: 21.688702,
      prod36: 22.577967,
      gs1: 21.701493,
      mpg1: 34.58209,
      gp1: 67,
      gs3: 24.015854,
      gs36_2: 23.154668,
      pts36: 26.911443,
      ast36: 9.634063,
      ts: 0.589464,
      years: 10,
      pick: 1,
      dmpg: -0.64882,
      old: 3,
    };
    for (const [k, v] of Object.entries(py)) expect(f[k], k).toBeCloseTo(v, 5);
  });

  it("has nothing to say without games last season", () => {
    const p = players.find((x) => x.id === 237)!;
    expect(ridgeFeatures(p, 2040, leagueRates(players, [2024]), careerOf.get(237), FROM)).toBe(
      undefined,
    );
  });
});

describe("ridge backtest", () => {
  it("reproduces the bake-off season by season", () => {
    for (const [season, ref] of Object.entries(SKLEARN)) {
      const b = ridgeBacktest(rows, Number(season));
      expect(b.n, season).toBe(ref.n);
      expect(b.modelMae, season).toBeCloseTo(ref.mae, 3);
    }
  });

  // Not 2004-05 or 2005-06: fitted on 2002-03 and 2002-04, when the draft records (from 2003)
  // cover almost no veteran, it trails the 3-2-1 projection by under 0.01 (scikit-learn too).
  it("beats the 3-2-1 projection and last season in every season from 2006-07", () => {
    for (const season of Object.keys(SKLEARN)
      .map(Number)
      .filter((x) => x >= 2006)) {
      const b = ridgeBacktest(rows, season);
      expect(b.modelMae, String(season)).toBeLessThan(b.production);
      expect(b.modelMae, String(season)).toBeLessThan(b.baselineMae);
    }
  });

  it("pools misses across seasons for ranges", () => {
    const pooled = pooledRidgeBacktest(rows, [2023, 2024, 2025]);
    expect(pooled.n).toBe(322 + 330 + 335);
    expect(pooled.p10).toBeLessThan(0);
    expect(pooled.p90).toBeGreaterThan(0);
    expect(pooled.modelMae).toBeCloseTo((1.7236 * 322 + 1.6755 * 330 + 1.987 * 335) / 987, 3);
  });
});
