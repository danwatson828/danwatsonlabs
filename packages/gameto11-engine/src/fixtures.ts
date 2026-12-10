/**
 * Fictional players for tests and demos. The repo's data-honesty rule: examples are made up.
 * Real profiles come from the pipeline export (docs/gameto11/model-spec.md, section 2).
 */
import { TYPICAL_MENTAL } from "./params";
import type { Body, Mental, Profile, Ratings, ShotMix } from "./types";

export const AVERAGE_BODY: Body = {
  heightIn: 77,
  weightLb: 210,
  wingspanIn: 81,
  standingReachIn: 102,
  firstStep: 50,
  lateralQuickness: 50,
  vertical: 50,
  strength: 50,
  handle: 50,
};

/** Usual opponents for the examples below: a fictional average big and guard. */
export const AVERAGE_BIG_BODY: Body = {
  heightIn: 83,
  weightLb: 245,
  wingspanIn: 88,
  standingReachIn: 110,
  firstStep: 38,
  lateralQuickness: 36,
  vertical: 56,
  strength: 60,
  handle: 32,
};

export const AVERAGE_GUARD_BODY: Body = {
  heightIn: 75,
  weightLb: 195,
  wingspanIn: 79,
  standingReachIn: 100,
  firstStep: 56,
  lateralQuickness: 56,
  vertical: 48,
  strength: 45,
  handle: 56,
};

export const AVERAGE_RATINGS: Ratings = {
  finishing: 0,
  midrange: 0,
  three: 0,
  creation: 0,
  ballSecurity: 0,
  offReb: 0,
  defReb: 0,
  hands: 0,
  rimProtection: 0,
  onBallDefense: 0,
  foulDraw: 0,
  foulProne: 0,
};

export const WING_MIX: ShotMix = { rim: 0.3, post: 0.08, floater: 0.07, mid: 0.35, three: 0.2 };

export interface ProfileOverrides extends Partial<
  Omit<Profile, "body" | "ratings" | "shotMix" | "opponent" | "field" | "mental">
> {
  body?: Partial<Body>;
  opponent?: Partial<Body>;
  field?: Partial<Body>;
  ratings?: Partial<Ratings>;
  shotMix?: Partial<ShotMix>;
  mental?: Partial<Mental>;
}

/** An average player of any era, with anything overridden. */
export function makeProfile(o: ProfileOverrides = {}): Profile {
  return {
    slug: o.slug ?? "average-wing",
    name: o.name ?? "Average Wing (fictional)",
    window: o.window ?? "peak",
    body: { ...AVERAGE_BODY, ...o.body },
    ratings: { ...AVERAGE_RATINGS, ...o.ratings },
    sd: o.sd ?? {},
    shotMix: { ...WING_MIX, ...o.shotMix },
    signatureMoves: o.signatureMoves ?? [],
    mental: { ...TYPICAL_MENTAL, ...o.mental },
    confidence: o.confidence ?? "solid",
    opponent: { ...AVERAGE_BODY, ...o.opponent },
    field: { ...AVERAGE_BODY, ...o.field },
  };
}

/** A 7'2" rim protector who lives in the post. */
export const EXAMPLE_BIG = makeProfile({
  slug: "example-big",
  name: "Example Big (fictional)",
  body: {
    heightIn: 86,
    weightLb: 265,
    wingspanIn: 92,
    standingReachIn: 116,
    firstStep: 35,
    lateralQuickness: 30,
    vertical: 55,
    strength: 85,
    handle: 30,
  },
  opponent: AVERAGE_BIG_BODY,
  ratings: {
    finishing: 1.5,
    midrange: -0.5,
    three: -1.5,
    rimProtection: 2.5,
    defReb: 2,
    offReb: 1.5,
  },
  shotMix: { rim: 0.4, post: 0.4, floater: 0.05, mid: 0.13, three: 0.02 },
  signatureMoves: ["post"],
});

/** A 5'10" shooter. */
export const EXAMPLE_SHOOTER = makeProfile({
  slug: "example-shooter",
  name: "Example Shooter (fictional)",
  body: {
    heightIn: 70,
    weightLb: 175,
    wingspanIn: 72,
    standingReachIn: 91,
    firstStep: 75,
    lateralQuickness: 70,
    vertical: 50,
    strength: 30,
    handle: 85,
  },
  opponent: AVERAGE_GUARD_BODY,
  ratings: { midrange: 2, three: 2.5, creation: 1.5, ballSecurity: 1, finishing: -0.5 },
  shotMix: { rim: 0.2, post: 0, floater: 0.1, mid: 0.3, three: 0.4 },
  signatureMoves: ["three"],
});

/** A quick, strong all-round scorer. */
export const EXAMPLE_WING = makeProfile({
  slug: "example-wing",
  name: "Example Wing (fictional)",
  body: {
    heightIn: 78,
    weightLb: 215,
    wingspanIn: 83,
    standingReachIn: 103,
    firstStep: 90,
    lateralQuickness: 85,
    vertical: 92,
    strength: 70,
    handle: 80,
  },
  ratings: {
    finishing: 1.9,
    midrange: 1.6,
    three: 0.4,
    creation: 2.4,
    ballSecurity: 0.8,
    offReb: 0.5,
    defReb: 0.3,
    hands: 2.1,
    rimProtection: 0.9,
    onBallDefense: 1.8,
    foulDraw: 1.2,
    foulProne: -0.4,
  },
  shotMix: { rim: 0.32, post: 0.08, floater: 0.05, mid: 0.4, three: 0.15 },
  signatureMoves: ["fadeaway"],
});
