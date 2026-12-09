import { describe, expect, it } from "vitest";
import { EXAMPLE_BIG, EXAMPLE_SHOOTER, EXAMPLE_WING, makeProfile } from "./fixtures";
import { PARAMS } from "./params";
import {
  LEVELS,
  MOVES,
  moveWeights,
  pBlock,
  pFoul,
  pMake,
  pOffRebound,
  pTurnover,
  separation,
} from "./probabilities";
import { rng } from "@dwl/player-model/sim";
import type { Profile } from "./types";

/** Random fictional profiles across a wide range, for property checks. */
function randomProfile(r: () => number, i: number): Profile {
  const z = () => (r() - 0.5) * 8; // −4 to +4 SD
  const a = () => r() * 100;
  const h = 66 + r() * 25;
  return makeProfile({
    slug: `p${i}`,
    body: {
      heightIn: h,
      weightLb: 150 + r() * 150,
      wingspanIn: h + r() * 10 - 2,
      standingReachIn: h * 1.33,
      firstStep: a(),
      lateralQuickness: a(),
      vertical: a(),
      strength: a(),
      handle: a(),
    },
    ratings: {
      finishing: z(),
      midrange: z(),
      three: z(),
      creation: z(),
      ballSecurity: z(),
      offReb: z(),
      defReb: z(),
      hands: z(),
      rimProtection: z(),
      onBallDefense: z(),
      foulDraw: z(),
      foulProne: z(),
    },
    signatureMoves: r() < 0.5 ? ["fadeaway"] : [],
  });
}

describe("every probability stays in bounds (model spec, section 11)", () => {
  it("over many generated matchups", () => {
    const r = rng(11);
    for (let i = 0; i < 500; i++) {
      const o = randomProfile(r, i);
      const d = randomProfile(r, i + 1000);
      const inBounds = (p: number, lo: number = PARAMS.probMin) => {
        expect(p).toBeGreaterThanOrEqual(lo);
        expect(p).toBeLessThanOrEqual(PARAMS.probMax);
      };
      inBounds(pTurnover(o, d));
      const w = moveWeights(o, d);
      expect(Object.values(w).reduce((s, x) => s + x, 0)).toBeCloseTo(1, 10);
      for (const m of MOVES) {
        inBounds(pFoul(o, d, m));
        inBounds(pOffRebound(o, d, m, false));
        inBounds(pOffRebound(o, d, m, true));
        if (m !== "putback") {
          const s = separation(o, d, m);
          expect(s.open + s.contested + s.smothered).toBeCloseTo(1, 10);
        }
        for (const l of LEVELS) {
          inBounds(pBlock(o, d, m, l));
          inBounds(pMake(o, d, m, l), PARAMS.makeMin);
        }
      }
    }
  });
});

describe("monotonic in skill and size", () => {
  const d = makeProfile();

  it("more skill never lowers a make chance", () => {
    for (const m of MOVES)
      for (const l of LEVELS) {
        let last = 0;
        for (let z = -3; z <= 3; z += 0.5) {
          const o = makeProfile({ ratings: { finishing: z, midrange: z, three: z } });
          const p = pMake(o, d, m, l);
          expect(p).toBeGreaterThanOrEqual(last);
          last = p;
        }
      }
  });

  it("more defender reach never raises a rim make chance", () => {
    const o = makeProfile();
    let last = 1;
    for (let reach = 90; reach <= 120; reach += 2) {
      const tall = makeProfile({ body: { standingReachIn: reach } });
      const p = pMake(o, tall, "drive", "contested");
      expect(p).toBeLessThanOrEqual(last);
      last = p;
    }
  });

  it("more defender quickness never makes drives more open", () => {
    const o = makeProfile();
    let last = 1;
    for (let q = 0; q <= 100; q += 10) {
      const p = separation(o, makeProfile({ body: { lateralQuickness: q } }), "drive").open;
      expect(p).toBeLessThanOrEqual(last);
      last = p;
    }
  });

  it("better ball security never adds turnovers", () => {
    let last = 1;
    for (let z = -3; z <= 3; z += 0.5) {
      const p = pTurnover(makeProfile({ ratings: { ballSecurity: z } }), d);
      expect(p).toBeLessThanOrEqual(last);
      last = p;
    }
  });
});

describe("the starting values describe an average pair", () => {
  const avg = makeProfile();

  it("are open 30%, contested 50%, smothered 20% of the time", () => {
    const s = separation(avg, avg, "pullup");
    expect(s.open).toBeCloseTo(0.3, 6);
    expect(s.contested).toBeCloseTo(0.5, 6);
    expect(s.smothered).toBeCloseTo(0.2, 6);
  });

  it("make contested shots at the base rates", () => {
    for (const m of MOVES)
      expect(pMake(avg, avg, m, "contested")).toBeCloseTo(PARAMS.make.base[m], 6);
  });

  it("put open and smothered jumpers 17 to 19 points apart", () => {
    for (const m of ["pullup", "three"] as const) {
      const gap = pMake(avg, avg, m, "open") - pMake(avg, avg, m, "smothered");
      expect(gap).toBeGreaterThan(0.17);
      expect(gap).toBeLessThan(0.19);
    }
  });
});

describe("matchup lean", () => {
  it("a big leans into the post against a small player, within the cap", () => {
    const vsSmall = moveWeights(EXAMPLE_BIG, EXAMPLE_SHOOTER);
    const vsBig = moveWeights(EXAMPLE_BIG, EXAMPLE_BIG);
    expect(vsSmall.post).toBeGreaterThan(vsBig.post);
  });

  it("signature moves get picked more", () => {
    const plain = makeProfile();
    const sig = makeProfile({ signatureMoves: ["fadeaway"] });
    expect(moveWeights(sig, plain).fadeaway).toBeGreaterThan(moveWeights(plain, plain).fadeaway);
  });
});

describe("edges are measured from the usual opponent (model spec, section 5)", () => {
  it("a shooter's own body never adds to his make chance: his rating already includes it", () => {
    const d = makeProfile();
    const huge = makeProfile({
      body: { heightIn: 88, weightLb: 320, strength: 100, vertical: 90 },
    });
    for (const m of ["drive", "post", "three"] as const)
      expect(pMake(huge, d, m, "contested")).toBeCloseTo(
        pMake(makeProfile(), d, m, "contested"),
        10,
      );
  });

  it("a defender smaller than the shooter's usual one gives up more in the post", () => {
    const small = makeProfile({ body: { heightIn: 74, weightLb: 190, strength: 40 } });
    expect(pMake(EXAMPLE_BIG, small, "post", "contested")).toBeGreaterThan(
      pMake(EXAMPLE_BIG, makeProfile({ body: EXAMPLE_BIG.opponent }), "post", "contested"),
    );
  });
});

describe("ball handling and sag (model 0.4.0)", () => {
  const d = makeProfile();
  it("a poor ball handler turns it over more and gets fewer open looks", () => {
    const poor = makeProfile({ body: { handle: 20 } });
    expect(pTurnover(poor, d)).toBeGreaterThan(pTurnover(makeProfile(), d));
    expect(separation(poor, d, "drive").open).toBeLessThan(
      separation(makeProfile(), d, "drive").open,
    );
  });

  it("a better than average handle helps a little; a worse one hurts a lot", () => {
    const gain = pTurnover(makeProfile(), d) - pTurnover(makeProfile({ body: { handle: 80 } }), d);
    const loss = pTurnover(makeProfile({ body: { handle: 20 } }), d) - pTurnover(makeProfile(), d);
    expect(loss).toBeGreaterThan(3 * gain);
  });

  it("a defender sags off a player who can't shoot: the lane is crowded, the jumper open", () => {
    const brick = makeProfile({ ratings: { midrange: -2, three: -2 } });
    expect(separation(brick, d, "drive").smothered).toBeGreaterThan(
      separation(makeProfile(), d, "drive").smothered,
    );
    expect(separation(brick, d, "pullup").open).toBeGreaterThan(
      separation(makeProfile(), d, "pullup").open,
    );
  });

  it("a smothered drive needs touch: a poor shooter finishes it worse", () => {
    const touch = makeProfile({ ratings: { finishing: 2, midrange: 1 } });
    const brick = makeProfile({ ratings: { finishing: 2, midrange: -2 } });
    expect(pMake(brick, d, "drive", "contested")).toBeCloseTo(
      pMake(touch, d, "drive", "contested"),
      10,
    );
    expect(pMake(brick, d, "drive", "smothered")).toBeLessThan(
      pMake(touch, d, "drive", "smothered"),
    );
  });

  it("a player leans away from what works worse than usual against this defender", () => {
    const shooter = makeProfile({
      shotMix: { rim: 0.4, post: 0, floater: 0, mid: 0.3, three: 0.3 },
    });
    const rimProtector = makeProfile({
      body: { standingReachIn: 116, vertical: 80 },
      ratings: { rimProtection: 3 },
    });
    expect(moveWeights(shooter, rimProtector).drive).toBeLessThan(moveWeights(shooter, d).drive);
    expect(moveWeights(shooter, rimProtector).three).toBeGreaterThan(moveWeights(shooter, d).three);
  });
});

describe("size matters where the spec says", () => {
  it("a 7'2\" rim protector blocks a 5'10\" shooter's drives far more than an average one", () => {
    const avg = makeProfile();
    expect(pBlock(EXAMPLE_SHOOTER, EXAMPLE_BIG, "drive", "contested")).toBeGreaterThan(
      2 * pBlock(EXAMPLE_SHOOTER, avg, "drive", "contested"),
    );
  });

  it("the shooter makes less at the rim than on jumpers against the big", () => {
    const rim = pMake(EXAMPLE_SHOOTER, EXAMPLE_BIG, "drive", "contested");
    const three = pMake(EXAMPLE_SHOOTER, EXAMPLE_BIG, "three", "contested");
    // The rim stays the higher-percentage shot, but blocks and length close most of the gap.
    const rimNet = rim * (1 - pBlock(EXAMPLE_SHOOTER, EXAMPLE_BIG, "drive", "contested"));
    const pullup = pMake(EXAMPLE_SHOOTER, EXAMPLE_BIG, "pullup", "contested");
    expect(rimNet).toBeLessThan(pullup);
    expect(three).toBeGreaterThan(PARAMS.make.base.three);
  });

  it("the big makes post-ups above the base rate against the small player", () => {
    expect(pMake(EXAMPLE_BIG, EXAMPLE_SHOOTER, "post", "contested")).toBeGreaterThan(
      PARAMS.make.base.post,
    );
  });

  it("a strong scorer gets more open against a weak defender", () => {
    const weak = makeProfile({ body: { lateralQuickness: 20 }, ratings: { onBallDefense: -2 } });
    expect(separation(EXAMPLE_WING, weak, "drive").open).toBeGreaterThan(
      separation(EXAMPLE_WING, makeProfile(), "drive").open,
    );
  });
});
