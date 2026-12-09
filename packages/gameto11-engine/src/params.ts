/**
 * Every number the simulation uses, in one place (model spec, section 5). These are starting
 * values: calibration (section 6) may change them, and any change that can move an outcome
 * bumps MODEL_VERSION's minor number (ADR-012). Units: logits unless noted; athletic ratings
 * 0-100; sizes in inches and pounds.
 */
import type { ChosenMove, Level, Move, Rules } from "./types";

/** major: a rule changed. minor: an outcome can change. patch: nothing that changes outcomes. */
export const MODEL_VERSION = "0.3.0";

/** ADR-010. The first player picked starts; the win probability runs both starts. */
export const RULES: Rules & { safetyStop: number } = {
  to: 11,
  winBy: 2,
  cap: 15,
  inside: 1,
  outside: 2,
  firstBall: "a",
  safetyStop: 400,
};

const byMove = <T>(v: Record<Move, T>) => v;

export const PARAMS = {
  /** Every probability is held in [probMin, probMax]; make chances in [makeMin, probMax]. */
  probMin: 0.005,
  makeMin: 0.03,
  probMax: 0.97,

  turnover: {
    /** About 8% of isolation possessions end in a turnover for an average pair. */
    base: 0.08,
    ballSecurity: 0.3,
    hands: 0.2,
    /** Per 10 points of (defender lateral quickness − offense first step). Calibrated (C5): at
     * 0.15 quick stars' turnovers stopped ranking like their real turnover ratios. */
    quickness: 0.05,
    /** Turnover kinds are cosmetic and come from the game stream's own roll. */
    kinds: { strip: 0.35, "lost handle": 0.3, travel: 0.2, charge: 0.15 },
  },

  moveChoice: {
    /** A signature move's weight is multiplied by 1 + this. */
    signatureBoost: 0.5,
    /** The matchup lean is exp(lean × edge), held between leanMin and leanMax. */
    lean: 0.3,
    leanMin: 0.67,
    leanMax: 1.5,
    /** Midrange shots split between pull-ups and fadeaways. */
    pullupShare: 0.7,
  },

  separation: {
    /** Per 10 points of (first step − defender lateral quickness); drives, pull-ups, threes,
     * floaters. Calibrated (C2): at 0.35 athletic wings out-shot far better real shooters. */
    quickness: 0.15,
    creation: 0.1,
    onBallDefense: 0.25,
    /** Per inch of the defender's reach edge. */
    reach: 0.05,
    /** Cut points so an average pair is smothered 20% and open 30% of the time. */
    cutSmothered: Math.log(0.2 / 0.8),
    cutContested: Math.log(0.7 / 0.3),
  },

  block: {
    base: byMove({
      drive: 0.08,
      post: 0.07,
      floater: 0.05,
      putback: 0.1,
      pullup: 0.008,
      fadeaway: 0.008,
      three: 0.008,
    }),
    rimProtection: 0.35,
    /** Per inch of the defender's leap edge (reach difference + 0.15 × vertical difference). */
    leap: 0.06,
    level: { open: -0.6, contested: 0, smothered: 0.4 } satisfies Record<Level, number>,
  },

  /** Inches of leap per point of vertical difference. */
  verticalInches: 0.15,

  make: {
    /** An average pair, contested shot. */
    base: byMove({
      drive: 0.55,
      post: 0.5,
      floater: 0.42,
      pullup: 0.4,
      fadeaway: 0.37,
      three: 0.33,
      putback: 0.58,
    }),
    /** Per z of the move's shooting rating. Calibrated (C2), from 0.3: 0.45 is as far as it goes
     * before a +3 shooter makes more than 70% of contested threes. */
    skill: 0.45,
    level: { open: 0.35, contested: 0, smothered: -0.45 } satisfies Record<Level, number>,
    signature: 0.25,
    /** On jumpers (pull-ups, fadeaways, threes). 0 since calibration (C2): high-usage creators
     * aren't more accurate in real games; creation buys open looks, through separation. */
    creation: 0,
    /** Per inch of the defender's leap edge, at the rim. */
    rimLeap: 0.04,
    /** Post-ups: per inch of height edge, per 10 lb of weight edge, per 10 points of strength edge. */
    postHeight: 0.05,
    postWeight: 0.1,
    postStrength: 0.1,
    /** Per inch of the defender's reach edge. */
    reach: byMove({
      drive: 0,
      post: 0,
      putback: 0,
      floater: 0.02,
      pullup: 0.01,
      three: 0.01,
      fadeaway: 0.005,
    }),
  },

  foul: {
    base: byMove({
      drive: 0.1,
      post: 0.1,
      putback: 0.1,
      floater: 0.04,
      pullup: 0.02,
      fadeaway: 0.02,
      three: 0.02,
    }),
    foulDraw: 0.25,
    foulProne: 0.15,
  },

  rebound: {
    /** Offensive rebound chance after a miss, by the missed move; blocked shots use `blocked`. */
    base: byMove({
      drive: 0.3,
      post: 0.3,
      putback: 0.3,
      floater: 0.25,
      pullup: 0.22,
      fadeaway: 0.22,
      three: 0.25,
    }),
    blocked: 0.2,
    skill: 0.3,
    /** Per inch of the offense's leap edge. */
    leap: 0.04,
    /** A miss at the rim that the offense rebounds becomes a putback this often. */
    putback: 0.6,
  },

  /** Share of the Scalabrine factor applied to turnovers and offensive rebounds. */
  scalabrineSide: 0.5,
} as const;

/** Moves whose misses come off at the rim, so an offensive rebound can be put back. */
export const RIM_MOVES: ReadonlySet<Move> = new Set<Move>(["drive", "post", "putback"]);

export const CHOSEN_MOVES: readonly ChosenMove[] = [
  "drive",
  "post",
  "floater",
  "pullup",
  "fadeaway",
  "three",
];
