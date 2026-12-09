import { describe, expect, it } from "vitest";
import { EXAMPLE_BIG, EXAMPLE_SHOOTER, EXAMPLE_WING, makeProfile } from "./fixtures";
import { matchupConfidence } from "./confidence";
import { dataRange, winProbability } from "./winprob";

describe("win probability (model spec, section 7)", () => {
  it("is exactly complementary when the order flips", () => {
    for (const [a, b] of [
      [EXAMPLE_WING, EXAMPLE_BIG],
      [EXAMPLE_SHOOTER, EXAMPLE_BIG],
      [EXAMPLE_SHOOTER, EXAMPLE_WING],
    ] as const) {
      const ab = winProbability(a, b, { games: 2_000, seed: 5 });
      const ba = winProbability(b, a, { games: 2_000, seed: 5 });
      expect(ab.winsA + ba.winsA).toBe(ab.games);
      expect(ab.firstBall).toBeCloseTo(ba.firstBall, 12);
    }
  });

  it("a mirror match lands at 50% within 1.5 points", () => {
    const p = makeProfile({ slug: "mirror" });
    const r = winProbability(p, p, { games: 10_000, seed: 3 });
    expect(Math.abs(r.pA - 0.5)).toBeLessThan(0.015);
  });

  it("the first ball is worth something, and the headline averages both starts", () => {
    const r = winProbability(EXAMPLE_WING, EXAMPLE_BIG, { games: 4_000, seed: 9 });
    expect(r.pA).toBeCloseTo((r.pAWhenAStarts + r.pAWhenBStarts) / 2, 12);
    expect(r.firstBall).toBeCloseTo(r.pAWhenAStarts - r.pAWhenBStarts, 12);
    expect(r.firstBall).toBeGreaterThan(0);
  });

  it("reports a sampling band of about one point at 10,000 games", () => {
    // Widest for an even matchup: 1.96 × √(0.25 / 10,000) ≈ 0.0098.
    const r = winProbability(makeProfile({ slug: "one" }), makeProfile({ slug: "two" }), {
      games: 10_000,
      seed: 1,
    });
    expect(r.band).toBeGreaterThan(0.009);
    expect(r.band).toBeLessThan(0.0101);
    const lopsided = winProbability(EXAMPLE_WING, EXAMPLE_SHOOTER, { games: 10_000, seed: 1 });
    expect(lopsided.band).toBeLessThan(r.band);
  });

  it("the better shooter wins when bodies are identical", () => {
    const shooter = makeProfile({ slug: "good", ratings: { midrange: 3, three: 3, finishing: 3 } });
    const bricklayer = makeProfile({
      slug: "bad",
      ratings: { midrange: -1, three: -1, finishing: -1 },
    });
    expect(winProbability(shooter, bricklayer, { games: 4_000, seed: 2 }).pA).toBeGreaterThan(0.75);
  });

  it("is the same on every visit for a matchup seed", () => {
    const one = winProbability(EXAMPLE_WING, EXAMPLE_BIG, { games: 1_000, seed: 77 });
    const two = winProbability(EXAMPLE_WING, EXAMPLE_BIG, { games: 1_000, seed: 77 });
    expect(two).toEqual(one);
  });

  it("reports make rates by move and shutouts", () => {
    const r = winProbability(EXAMPLE_WING, EXAMPLE_SHOOTER, { games: 2_000, seed: 4 });
    const drives = r.makeRates.a.drive;
    expect(drives.attempts).toBeGreaterThan(0);
    expect(drives.made).toBeLessThanOrEqual(drives.attempts);
    expect(r.shutouts[0]).toBeGreaterThanOrEqual(0);
    expect(r.avgScore[0]).toBeGreaterThan(0);
  });
});

describe("data range", () => {
  it("collapses when nothing is uncertain", () => {
    const r = dataRange(EXAMPLE_WING, EXAMPLE_BIG, { draws: 10, games: 300, seed: 8 });
    expect(r.p10).toBe(r.p90);
  });

  it("is wider for thin data than for solid data", () => {
    const thinSd = {
      finishing: 0.8,
      midrange: 0.8,
      three: 0.8,
      hands: 0.8,
      rimProtection: 0.8,
      wingspanIn: 3,
      firstStep: 12,
    };
    const solid = makeProfile({ slug: "solid", sd: { finishing: 0.05, midrange: 0.05 } });
    const thin = makeProfile({ slug: "thin", sd: thinSd, confidence: "thin" });
    const vs = makeProfile({ slug: "vs" });
    const s = dataRange(solid, vs, { draws: 20, games: 500, seed: 6 });
    const t = dataRange(thin, vs, { draws: 20, games: 500, seed: 6 });
    expect(t.p90 - t.p10).toBeGreaterThan(s.p90 - s.p10);
  });
});

describe("confidence", () => {
  it("a matchup takes the weaker tag", () => {
    const solid = makeProfile({ confidence: "solid" });
    const gaps = makeProfile({ confidence: "some-gaps" });
    const thin = makeProfile({ confidence: "thin" });
    expect(matchupConfidence(solid, solid)).toBe("solid");
    expect(matchupConfidence(solid, gaps)).toBe("some-gaps");
    expect(matchupConfidence(thin, gaps)).toBe("thin");
  });
});

describe("progress", () => {
  it("reports up to 1 and never changes a result", () => {
    const seen: number[] = [];
    const a = makeProfile({ slug: "p1" });
    const b = makeProfile({ slug: "p2", ratings: { three: 1 } });
    const r = winProbability(a, b, { games: 2_000, seed: 3, onProgress: (d) => seen.push(d) });
    expect(seen[seen.length - 1]).toBe(1);
    expect(seen).toEqual([...seen].sort((x, y) => x - y));
    expect(r).toEqual(winProbability(a, b, { games: 2_000, seed: 3 }));
  });
});
