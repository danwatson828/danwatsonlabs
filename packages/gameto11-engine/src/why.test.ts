import { describe, expect, it } from "vitest";
import { EXAMPLE_BIG, EXAMPLE_WING, makeProfile } from "./fixtures";
import { GROUPS, evenOut, whyFactors } from "./why";
import { winProbability } from "./winprob";

describe("factor ablation (model spec, section 8)", () => {
  it("credits a single difference with nearly the whole edge", () => {
    const quick = makeProfile({ slug: "quick", body: { firstStep: 90, lateralQuickness: 90 } });
    const slow = makeProfile({ slug: "slow", body: { firstStep: 20, lateralQuickness: 20 } });
    const w = whyFactors(quick, slow, { games: 2_000, seed: 12 });
    expect(w.effects[0]!.group).toBe("quickness");
    expect(w.effects[0]!.effect).toBeGreaterThan(0.05);
    for (const e of w.effects.slice(1)) expect(e.effect).toBe(0);
    expect(Math.abs(w.leftover)).toBeLessThan(0.01);
  });

  it("groups that are equal for both players get exactly zero", () => {
    const w = whyFactors(
      EXAMPLE_WING,
      makeProfile({ slug: "same-shot", ratings: { three: EXAMPLE_WING.ratings.three } }),
      {
        games: 1_000,
        seed: 3,
      },
    );
    expect(w.effects.find((e) => e.group === "three")!.effect).toBe(0);
    expect(w.effects.find((e) => e.group === "scalabrine")!.effect).toBe(0);
  });

  it("flips sign exactly when the order flips", () => {
    const ab = whyFactors(EXAMPLE_WING, EXAMPLE_BIG, { games: 1_000, seed: 21 });
    const ba = whyFactors(EXAMPLE_BIG, EXAMPLE_WING, { games: 1_000, seed: 21 });
    for (const e of ab.effects)
      expect(ba.effects.find((f) => f.group === e.group)!.effect).toBeCloseTo(-e.effect, 12);
  });

  it("covers every group, sorted by size", () => {
    const w = whyFactors(EXAMPLE_WING, EXAMPLE_BIG, { games: 1_000, seed: 2 });
    expect(w.effects.map((e) => e.group).sort()).toEqual(Object.keys(GROUPS).sort());
    const sizes = w.effects.map((e) => Math.abs(e.effect));
    expect(sizes).toEqual([...sizes].sort((x, y) => y - x));
  });

  it("evening out the Scalabrine factor gives the plain model exactly", () => {
    const scal = makeProfile({ slug: "scal", scalabrineFactor: 2.5 });
    const plainScal = makeProfile({ slug: "scal" });
    const star = makeProfile({
      slug: "star",
      ratings: { finishing: 3, midrange: 3, three: 3, creation: 3 },
    });
    const [x, y] = evenOut(scal, star, "scalabrine");
    expect(winProbability(x, y, { games: 2_000, seed: 4 }).winsA).toBe(
      winProbability(plainScal, star, { games: 2_000, seed: 4 }).winsA,
    );
    const w = whyFactors(scal, star, { games: 2_000, seed: 4 });
    expect(w.effects.find((e) => e.group === "scalabrine")!.effect).toBeGreaterThan(0.3);
  });

  it("keeps bodies possible when evening size", () => {
    const [x, y] = evenOut(EXAMPLE_WING, EXAMPLE_BIG, "size");
    expect(x.body.heightIn).toBe(y.body.heightIn);
    expect(x.body.standingReachIn).toBeGreaterThan(x.body.heightIn);
    expect(x.body.weightLb).toBe(EXAMPLE_WING.body.weightLb);
  });
});
