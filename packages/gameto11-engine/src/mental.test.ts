import { describe, expect, it } from "vitest";
import { makeProfile } from "./fixtures";
import { lift, mentalShift, onTheLine } from "./mental";
import { PARAMS, TYPICAL_MENTAL } from "./params";
import { winProbability } from "./winprob";

const TYPICAL = lift(TYPICAL_MENTAL);

describe("mental ratings (ADR-013)", () => {
  it("a typical player moves nothing, at any score", () => {
    for (let a = 0; a <= 15; a++)
      for (let b = 0; b <= 15; b++) expect(mentalShift([a, b], 0, TYPICAL, TYPICAL)).toBe(0);
  });

  it("competitiveness lifts the trailer's shots and cuts the leader's, more as he falls behind", () => {
    const fighter = lift({ ...TYPICAL_MENTAL, competitiveness: 100 });
    const down = [1, 2, 3, 4, 6].map((d) => mentalShift([0, d], 0, fighter, TYPICAL));
    expect(down[0]).toBeGreaterThan(0);
    for (let i = 1; i < down.length; i++) expect(down[i]).toBeGreaterThanOrEqual(down[i - 1]!);
    // Capped: six down is no worse than the cap.
    expect(down[4]).toBeCloseTo(PARAMS.mental.fightOffense, 12);
    // Leading him: the leader's shots drop.
    expect(mentalShift([4, 0], 0, TYPICAL, fighter)).toBeCloseTo(-PARAMS.mental.fightDefense, 12);
    // Tied, or the fighter leading, it does nothing.
    expect(mentalShift([5, 5], 0, fighter, TYPICAL)).toBe(0);
    expect(mentalShift([5, 2], 0, fighter, TYPICAL)).toBe(0);
  });

  it("clutch and aura only count when the game is on the line", () => {
    expect(onTheLine([9, 8])).toBe(true);
    expect(onTheLine([10, 10])).toBe(true);
    expect(onTheLine([7, 6])).toBe(false); // not late
    expect(onTheLine([10, 6])).toBe(false); // not close
    const clutch = lift({ ...TYPICAL_MENTAL, clutch: 100 });
    const aura = lift({ ...TYPICAL_MENTAL, aura: 100 });
    expect(mentalShift([3, 3], 0, clutch, aura)).toBe(0);
    expect(mentalShift([9, 9], 0, clutch, TYPICAL)).toBeCloseTo(PARAMS.mental.clutch, 12);
    expect(mentalShift([9, 9], 0, TYPICAL, aura)).toBeCloseTo(-PARAMS.mental.aura, 12);
    // A rating under 50 works the other way: a shaky shooter misses more.
    const shaky = lift({ ...TYPICAL_MENTAL, clutch: 0 });
    expect(mentalShift([9, 9], 0, shaky, TYPICAL)).toBeCloseTo(-PARAMS.mental.clutch, 12);
  });

  it("two legends of the same mind are a fair fight", () => {
    const m = { competitiveness: 99, clutch: 99, aura: 99 };
    const p = winProbability(makeProfile({ slug: "x", mental: m }), makeProfile({ mental: m }), {
      games: 4_000,
      seed: 2,
    }).pA;
    expect(Math.abs(p - 0.5)).toBeLessThan(0.03);
  });
});

describe("C10: competitiveness makes blowouts rare, not upsets common", () => {
  const better = makeProfile({ slug: "better", ratings: { finishing: 1, midrange: 1, three: 1 } });
  const typical = makeProfile();
  const fighter = makeProfile({ slug: "fighter", mental: { competitiveness: 99 } });
  const vsTypical = winProbability(better, typical, { games: 10_000, seed: 4 });
  const vsFighter = winProbability(better, fighter, { games: 10_000, seed: 4 });

  it("the better player shuts out a fighter far less often", () => {
    expect(vsFighter.shutouts[0]).toBeLessThan(vsTypical.shutouts[0] * 0.6);
    expect(vsFighter.avgScore[1]).toBeGreaterThan(vsTypical.avgScore[1]);
  });

  it("and still wins more than he loses", () => {
    expect(vsFighter.pA).toBeGreaterThan(0.5);
    expect(vsFighter.pA).toBeLessThan(vsTypical.pA);
  });
});

describe("C11: skill still decides", () => {
  it("a much better player beats a typical player with the greatest mind ever", () => {
    const much = makeProfile({
      slug: "much",
      ratings: { finishing: 2, midrange: 2, three: 2, creation: 1 },
    });
    const legend = makeProfile({ mental: { competitiveness: 99, clutch: 99, aura: 99 } });
    const p = winProbability(much, legend, { games: 10_000, seed: 6 }).pA;
    expect(p).toBeGreaterThan(0.55);
  });

  it("the greatest mind ever is worth something, but not everything, between equals", () => {
    const legend = makeProfile({
      slug: "legend",
      mental: { competitiveness: 99, clutch: 99, aura: 99 },
    });
    const p = winProbability(legend, makeProfile(), { games: 10_000, seed: 6 }).pA;
    expect(p).toBeGreaterThan(0.58);
    expect(p).toBeLessThan(0.72);
  });
});
