/**
 * The chance of every outcome in a possession, for one player on offense (O) against one on
 * defense (D). Model spec, section 5. Every function here depends only on the two profiles,
 * so a game builds the table once per direction and every roll looks its chance up.
 */
import { lift, type Lift } from "./mental";
import { AVERAGE_RATINGS } from "./fixtures";
import { CHOSEN_MOVES, PARAMS } from "./params";
import type { Body, ChosenMove, Level, Move, Profile } from "./types";

export const MOVES: readonly Move[] = [...CHOSEN_MOVES, "putback"];
export const LEVELS: readonly Level[] = ["open", "contested", "smothered"];

const JUMPERS: ReadonlySet<Move> = new Set<Move>(["pullup", "fadeaway", "three"]);
/** Moves where the first step against lateral quickness decides how open the shot is. */
const QUICK_MOVES: ReadonlySet<Move> = new Set<Move>(["drive", "pullup", "three", "floater"]);

export const logit = (p: number): number => Math.log(p / (1 - p));
export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const toProb = (x: number, lo: number = PARAMS.probMin): number =>
  clamp(sigmoid(x), lo, PARAMS.probMax);

/*
 * Matchup edges (model spec, section 5). A rating already describes a player against the
 * opponent he usually faced (Profile.opponent), so an edge is only how this opponent differs
 * from that one. A roll driven by one player's skill (a make, a block) measures the other
 * player against that player's usual opponent. A roll driven by both (separation, turnovers,
 * rebounds) takes the average of the two views.
 */

/** Reach plus a share of the vertical, in inches. */
const leap = (b: Body): number => b.standingReachIn + PARAMS.verticalInches * b.vertical;

/** How much farther D reaches than the defenders O's shooting was rated against. */
const reachOnShooter = (o: Profile, d: Profile): number =>
  d.body.standingReachIn - o.opponent.standingReachIn;

/** How much higher D gets than the defenders O's finishing was rated against, in inches. */
const leapOnShooter = (o: Profile, d: Profile): number => leap(d.body) - leap(o.opponent);

/** How much lower O gets than the shooters D's blocks were rated against, in inches. */
const leapOnBlocker = (o: Profile, d: Profile): number => leap(d.opponent) - leap(o.body);

/** The defender's length edge seen from both sides, in inches. Positive favors the defense. */
const reachEdge = (o: Profile, d: Profile): number =>
  (reachOnShooter(o, d) + d.opponent.standingReachIn - o.body.standingReachIn) / 2;

/**
 * The defender's leap edge on a rebound, seen from both sides, in inches. Positive favors the
 * defense. Real rebound rates were earned against everyone crashing the glass, not only the man
 * guarding him, so each side is measured from his era's average body across every position
 * (ADR-015), where the other edges use the usual opponent at his position.
 */
const reboundEdge = (o: Profile, d: Profile): number =>
  (leap(d.body) - leap(o.field) + leap(d.field) - leap(o.body)) / 2;

/** First step against lateral quickness, seen from both sides, in tens of points. Positive
 * favors the offense. */
const quickEdge = (o: Profile, d: Profile): number =>
  (o.body.firstStep -
    d.opponent.firstStep +
    o.opponent.lateralQuickness -
    d.body.lateralQuickness) /
  20;

/** Ball handling against an average player's, in tens of points, weighted. Every possession
 * starts at the check, so every move starts off the dribble: an average handle is enough to get
 * into a move, a better one helps a little, and a poor one costs a lot. */
const handleEdge = (o: Profile, w: { handleBelow: number; handleAbove: number }): number => {
  const x = (o.body.handle - 50) / 10;
  return x < 0 ? w.handleBelow * x : w.handleAbove * x;
};

/** How much the defender respects O's jumper, in standard deviations (capped). A defender sags
 * off a poor shooter, which crowds the rim and leaves the jumper open. */
const threat = (o: Profile): number =>
  clamp(
    Math.max(o.ratings.midrange, o.ratings.three),
    -PARAMS.separation.threatCap,
    PARAMS.separation.threatCap,
  );

/** The shooting rating a move uses. A smothered drive or post-up never gets all the way to the
 * rim: it ends in a short shot over the defender, which takes touch as well as finishing. */
function skill(o: Profile, m: Move, l: Level): number {
  const r = o.ratings;
  switch (m) {
    case "drive":
    case "post":
      return l === "smothered" ? (r.finishing + r.midrange) / 2 : r.finishing;
    case "putback":
      return r.finishing;
    case "floater":
      return (r.finishing + r.midrange) / 2;
    case "pullup":
    case "fadeaway":
      return r.midrange;
    case "three":
      return r.three;
  }
}

const isSignature = (o: Profile, m: Move): boolean =>
  m !== "putback" && o.signatureMoves.includes(m);

/** Step 2: the chance O loses the ball before a move. */
export function pTurnover(o: Profile, d: Profile): number {
  const t = PARAMS.turnover;
  return toProb(
    logit(t.base) -
      t.ballSecurity * o.ratings.ballSecurity +
      t.hands * d.ratings.hands -
      t.quickness * quickEdge(o, d) -
      handleEdge(o, t),
  );
}

/** Expected points from one move by O against D, as a share of what a make is worth. */
function moveValue(o: Profile, d: Profile, m: ChosenMove): number {
  const sep = separation(o, d, m);
  let v = 0;
  for (const l of LEVELS) v += sep[l] * (1 - pBlock(o, d, m, l)) * pMake(o, d, m, l);
  return v;
}

/** O's usual defender: his usual opponent's body, average skills, and the same usual opponent. */
const usualDefender = (o: Profile): Profile => ({
  ...o,
  slug: "usual-defender",
  body: o.opponent,
  ratings: { ...AVERAGE_RATINGS },
  signatureMoves: [],
});

/**
 * Step 3: how often O picks each move against D. Sums to 1. A player's shot mix is what he
 * chose against his usual defender, so against this one he leans toward the moves that work
 * better than usual and away from the ones that work worse, within a cap.
 */
export function moveWeights(o: Profile, d: Profile): Record<ChosenMove, number> {
  const c = PARAMS.moveChoice;
  const mix = o.shotMix;
  const share: Record<ChosenMove, number> = {
    drive: mix.rim,
    post: mix.post,
    floater: mix.floater,
    pullup: mix.mid * c.pullupShare,
    fadeaway: mix.mid * (1 - c.pullupShare),
    three: mix.three,
  };
  const usual = usualDefender(o);
  const w = {} as Record<ChosenMove, number>;
  let total = 0;
  for (const m of CHOSEN_MOVES) {
    let lean = 1;
    if (share[m] > 0) {
      const ratio = moveValue(o, d, m) / moveValue(o, usual, m);
      lean = clamp(ratio ** c.lean, c.leanMin, c.leanMax);
    }
    w[m] = Math.max(0, share[m]) * (isSignature(o, m) ? 1 + c.signatureBoost : 1) * lean;
    total += w[m];
  }
  for (const m of CHOSEN_MOVES) w[m] = total > 0 ? w[m] / total : 1 / CHOSEN_MOVES.length;
  return w;
}

/** Step 4: how open the shot is, from an ordered logit. Putbacks skip this step. */
export function separation(o: Profile, d: Profile, m: Move): Record<Level, number> {
  if (m === "putback") return { open: 0, contested: 1, smothered: 0 };
  const s = PARAMS.separation;
  // A sagging defender crowds the lane and gives up the jumper. A post-up backs him down anyway.
  const sag = m === "post" ? 0 : (JUMPERS.has(m) ? -1 : 1) * s.sag * threat(o);
  // Backing down from the check is a short, strong dribble; every other move needs a handle.
  const handle = (m === "post" || m === "fadeaway" ? s.postHandleShare : 1) * handleEdge(o, s);
  const q =
    (QUICK_MOVES.has(m) ? s.quickness * quickEdge(o, d) : 0) +
    s.creation * o.ratings.creation +
    handle +
    sag -
    s.onBallDefense * d.ratings.onBallDefense -
    s.reach * reachEdge(o, d);
  const smothered = sigmoid(s.cutSmothered - q);
  const notOpen = sigmoid(s.cutContested - q);
  return { open: 1 - notOpen, contested: notOpen - smothered, smothered };
}

/** Step 5: the chance D blocks the shot. */
export function pBlock(o: Profile, d: Profile, m: Move, l: Level): number {
  const b = PARAMS.block;
  return toProb(
    logit(b.base[m]) +
      b.rimProtection * d.ratings.rimProtection +
      (leapOnBlocker(o, d) > 0 ? PARAMS.make.sizeAtLevel[l] : 1) * b.leap * leapOnBlocker(o, d) +
      b.level[l],
  );
}

/** Step 6: the chance an unblocked shot goes in. */
export function pMake(o: Profile, d: Profile, m: Move, l: Level, selfCreated = true): number {
  const k = PARAMS.make;
  let size: number;
  const u = o.opponent;
  if (m === "drive" || m === "putback") size = -k.rimLeap * leapOnShooter(o, d);
  else if (m === "post")
    size =
      k.postHeight * (u.heightIn - d.body.heightIn) +
      (k.postWeight * (u.weightLb - d.body.weightLb)) / 10 +
      (k.postStrength * (u.strength - d.body.strength)) / 10;
  else size = -k.reach[m] * reachOnShooter(o, d);
  return toProb(
    logit(k.base[m]) +
      k.skill * skill(o, m, l) +
      k.level[l] +
      (size < 0 ? k.sizeAtLevel[l] : 1) * size +
      (isSignature(o, m) ? k.signature : 0) +
      (JUMPERS.has(m) ? k.creation * o.ratings.creation : 0) +
      (selfCreated && m !== "putback" ? k.selfCreation * Math.max(0, o.ratings.creation) : 0),
    PARAMS.makeMin,
  );
}

/** Step 7: the chance of a foul on the attempt. No free throws: a foul only keeps the ball. */
export function pFoul(o: Profile, d: Profile, m: Move): number {
  const f = PARAMS.foul;
  return toProb(
    logit(f.base[m]) + f.foulDraw * o.ratings.foulDraw + f.foulProne * d.ratings.foulProne,
  );
}

/** Step 8: the chance O gets the rebound of its own miss. */
export function pOffRebound(o: Profile, d: Profile, m: Move, blocked: boolean): number {
  const r = PARAMS.rebound;
  return toProb(
    logit(blocked ? r.blocked : r.base[m]) +
      r.skill * (o.ratings.offReb - d.ratings.defReb) -
      r.leap * reboundEdge(o, d),
  );
}

/** Every chance for O on offense against D, computed once per game direction. */
export interface Table {
  turnover: number;
  /** Cumulative move weights in CHOSEN_MOVES order, for one roll. */
  moveCum: number[];
  moveP: Record<ChosenMove, number>;
  signature: Record<Move, boolean>;
  separation: Record<ChosenMove, Record<Level, number>>;
  block: Record<Move, Record<Level, number>>;
  make: Record<Move, Record<Level, number>>;
  foul: Record<Move, number>;
  offReb: Record<Move, number>;
  offRebBlocked: number;
  /** The offense's mental ratings as lifts; the game reads them with the score (mental.ts). */
  mental: Lift;
}

const byLevel = (f: (l: Level) => number): Record<Level, number> => ({
  open: f("open"),
  contested: f("contested"),
  smothered: f("smothered"),
});

function perMove<T>(f: (m: Move) => T): Record<Move, T> {
  const out = {} as Record<Move, T>;
  for (const m of MOVES) out[m] = f(m);
  return out;
}

export function buildTable(o: Profile, d: Profile): Table {
  const moveP = moveWeights(o, d);
  let cum = 0;
  const moveCum = CHOSEN_MOVES.map((m) => (cum += moveP[m]));
  const sep = {} as Record<ChosenMove, Record<Level, number>>;
  for (const m of CHOSEN_MOVES) sep[m] = separation(o, d, m);
  return {
    turnover: pTurnover(o, d),
    moveCum,
    moveP,
    signature: perMove((m) => isSignature(o, m)),
    separation: sep,
    block: perMove((m) => byLevel((l) => pBlock(o, d, m, l))),
    make: perMove((m) => byLevel((l) => pMake(o, d, m, l))),
    foul: perMove((m) => pFoul(o, d, m)),
    offReb: perMove((m) => pOffRebound(o, d, m, false)),
    offRebBlocked: pOffRebound(o, d, "drive", true),
    mental: lift(o.mental),
  };
}
