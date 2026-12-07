import { describe, expect, it } from "vitest";
import {
  extraScatter,
  fitLine,
  minutesCapped,
  rng,
  simulateLeague,
  type SimModel,
  type SimTeam,
} from "./sim";

const conf = (c: string, n: number, base: number, step: number): SimTeam[] =>
  Array.from({ length: n }, (_, i) => ({
    code: `${c}${i}`,
    conference: c,
    rotation: Array.from({ length: 8 }, () => (base + i * step) / 8),
  }));

const LEAGUE = [...conf("E", 15, 80, 2), ...conf("W", 15, 80, 2)];
// Net rating 0 at a rotation of 94 GS, +1 per GS; wins 41 + 2.5 per point of net rating.
const MODEL: SimModel = {
  errors: [-2, -1, 0, 1, 2],
  toNet: { a: -94, b: 1, residSd: 2 },
  toWins: { a: 41, b: 2.5 },
};

describe("rng", () => {
  it("repeats for a seed and stays in [0, 1)", () => {
    const a = rng(7);
    const b = rng(7);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
  });
});

describe("fitLine (ordinary least squares)", () => {
  it("recovers an exact line", () => {
    const f = fitLine([1, 2, 3, 4], [3, 5, 7, 9]);
    expect(f.a).toBeCloseTo(1);
    expect(f.b).toBeCloseTo(2);
    expect(f.r2).toBeCloseTo(1);
    expect(f.residSd).toBeCloseTo(0);
    expect(f.n).toBe(4);
  });
  it("reports scatter as residual spread and a lower R²", () => {
    const f = fitLine([1, 2, 3, 4], [3, 6, 6, 9]);
    expect(f.r2).toBeLessThan(1);
    expect(f.residSd).toBeGreaterThan(0);
  });
});

describe("simulateLeague", () => {
  it("is reproducible: the same seed gives the same seasons", () => {
    const a = simulateLeague(LEAGUE, MODEL, { runs: 200, seed: 42 });
    const b = simulateLeague(LEAGUE, MODEL, { runs: 200, seed: 42 });
    const c = simulateLeague(LEAGUE, MODEL, { runs: 200, seed: 43 });
    expect(a).toEqual(b);
    expect(a.teams.map((t) => t.mean)).not.toEqual(c.teams.map((t) => t.mean));
  });

  it("centers on the expected wins when nothing is uncertain but the games", () => {
    const sure: SimModel = { ...MODEL, errors: [0], toNet: { ...MODEL.toNet, residSd: 0 } };
    const r = simulateLeague(LEAGUE, sure, { runs: 2000, seed: 1 });
    for (const t of r.teams) {
      const strength = LEAGUE.find((x) => x.code === t.code)!.rotation.reduce((a, b) => a + b, 0);
      const expected = Math.min(82, Math.max(0, 41 + 2.5 * (strength - 94)));
      expect(t.expected).toBeCloseTo(expected, 6);
      expect(Math.abs(t.mean - expected)).toBeLessThan(0.6);
    }
  });

  it("keeps wins between 0 and 82 and counts every run in the histogram", () => {
    const r = simulateLeague(LEAGUE, MODEL, { runs: 300, seed: 5 });
    for (const t of r.teams) {
      expect(t.histogram).toHaveLength(83);
      expect(t.histogram.reduce((a, b) => a + b, 0)).toBe(300);
      expect(t.p10).toBeLessThanOrEqual(t.p50);
      expect(t.p50).toBeLessThanOrEqual(t.p90);
    }
  });

  it("hands out exactly 6 playoff and 4 play-in spots per conference each season", () => {
    const r = simulateLeague(LEAGUE, MODEL, { runs: 500, seed: 9 });
    for (const c of ["E", "W"]) {
      const ts = r.teams.filter((t) => t.conference === c);
      expect(ts.reduce((a, t) => a + t.playoff, 0)).toBeCloseTo(6, 6);
      expect(ts.reduce((a, t) => a + t.playIn, 0)).toBeCloseTo(4, 6);
    }
  });

  it("gives the stronger roster more wins and better odds", () => {
    const r = simulateLeague(LEAGUE, MODEL, { runs: 1000, seed: 3 });
    const best = r.teams.find((t) => t.code === "E14")!;
    const worst = r.teams.find((t) => t.code === "E0")!;
    expect(best.mean).toBeGreaterThan(worst.mean + 20);
    expect(best.playoff).toBeGreaterThan(0.95);
    expect(worst.playoff).toBeLessThan(0.05);
  });

  it("widens the range when player projections are less certain", () => {
    const tight = simulateLeague(LEAGUE, { ...MODEL, errors: [0] }, { runs: 1500, seed: 11 });
    const loose = simulateLeague(
      LEAGUE,
      { ...MODEL, errors: [-6, -3, 0, 3, 6] },
      { runs: 1500, seed: 11 },
    );
    const width = (r: typeof tight) => r.teams.reduce((a, t) => a + t.p90 - t.p10, 0);
    expect(width(loose)).toBeGreaterThan(width(tight));
  });
});

describe("minutesCapped", () => {
  it("counts the best players first until 240 minutes a game are used up", () => {
    // Six players at 36 minutes use 216; the seventh gets the last 24 of his 36; the eighth none.
    const ps = [4, 10, 9, 3, 8, 7, 6, 5].map((gs) => ({ gs, mpg: 36 }));
    expect(minutesCapped(ps)).toBeCloseTo(10 + 9 + 8 + 7 + 6 + 5 + 4 * (24 / 36), 10);
  });

  it("sums everyone when the roster is short of 240 minutes", () => {
    expect(
      minutesCapped([
        { gs: 5, mpg: 30 },
        { gs: 3, mpg: 20 },
      ]),
    ).toBe(8);
  });
});

describe("extraScatter", () => {
  it("removes the part of a fit's scatter that player misses already explain", () => {
    // Fit scatter 5; 8 players with miss variance 2 each → 16 strength variance, slope 1 → 16 of 25.
    const errors = [-Math.SQRT2, Math.SQRT2];
    expect(extraScatter({ b: 1, residSd: 5 }, errors, 8)).toBeCloseTo(3, 6);
  });
  it("never goes below zero when player misses explain all of it", () => {
    expect(extraScatter({ b: 1, residSd: 1 }, [-3, 3], 8)).toBe(0);
  });
});
