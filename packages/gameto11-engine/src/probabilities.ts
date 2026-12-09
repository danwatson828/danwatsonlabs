/**
 * The chance of every outcome in a possession, for one player on offense (O) against one on
 * defense (D). Model spec, section 5. Every function here depends only on the two profiles,
 * so a game builds the table once per direction and every roll looks its chance up.
 */
import { CHOSEN_MOVES, PARAMS } from "./params";
import type { ChosenMove, Level, Move, Profile } from "./types";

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

/**
 * The Scalabrine factor working for the offense. One difference, so equal factors cancel
 * exactly (not just to rounding), and a roll can never be credited to a factor that cancels.
 */
const netFactor = (o: Profile, d: Profile): number => o.scalabrineFactor - d.scalabrineFactor;

/** How much farther the defender reaches than the shooter, in inches. */
const reachEdge = (o: Profile, d: Profile): number =>
  d.body.standingReachIn - o.body.standingReachIn;

/** The defender's leap edge in inches: reach difference plus a share of the vertical difference. */
const leapEdge = (o: Profile, d: Profile): number =>
  reachEdge(o, d) + PARAMS.verticalInches * (d.body.vertical - o.body.vertical);

/** First step against lateral quickness, in tens of points. Positive favors the offense. */
const quickEdge = (o: Profile, d: Profile): number =>
  (o.body.firstStep - d.body.lateralQuickness) / 10;

/** The shooting rating a move uses. */
function skill(o: Profile, m: Move): number {
  const r = o.ratings;
  switch (m) {
    case "drive":
    case "post":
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
export function pTurnover(o: Profile, d: Profile, factor = true): number {
  const t = PARAMS.turnover;
  const s = factor ? netFactor(o, d) : 0;
  return toProb(
    logit(t.base) -
      t.ballSecurity * o.ratings.ballSecurity +
      t.hands * d.ratings.hands -
      t.quickness * quickEdge(o, d) -
      PARAMS.scalabrineSide * s,
  );
}

/** Step 3: how often O picks each move against D. Sums to 1. */
export function moveWeights(o: Profile, d: Profile): Record<ChosenMove, number> {
  const c = PARAMS.moveChoice;
  const mix = o.shotMix;
  const reach = reachEdge(o, d);
  const share: Record<ChosenMove, number> = {
    drive: mix.rim,
    post: mix.post,
    floater: mix.floater,
    pullup: mix.mid * c.pullupShare,
    fadeaway: mix.mid * (1 - c.pullupShare),
    three: mix.three,
  };
  const edge: Record<ChosenMove, number> = {
    drive: quickEdge(o, d),
    post: (o.body.heightIn - d.body.heightIn) / 2 + (o.body.weightLb - d.body.weightLb) / 20,
    floater: 0,
    // Not the shooter's own skill: his shot mix already shows it (C3).
    pullup: -reach / 4,
    fadeaway: -reach / 4,
    three: -reach / 4,
  };
  const w = {} as Record<ChosenMove, number>;
  let total = 0;
  for (const m of CHOSEN_MOVES) {
    const lean = clamp(Math.exp(c.lean * edge[m]), c.leanMin, c.leanMax);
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
  const q =
    (QUICK_MOVES.has(m) ? s.quickness * quickEdge(o, d) : 0) +
    s.creation * o.ratings.creation -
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
      b.leap * leapEdge(o, d) +
      b.level[l],
  );
}

/** Step 6: the chance an unblocked shot goes in. */
export function pMake(o: Profile, d: Profile, m: Move, l: Level, factor = true): number {
  const k = PARAMS.make;
  let size: number;
  if (m === "drive" || m === "putback") size = -k.rimLeap * leapEdge(o, d);
  else if (m === "post")
    size =
      k.postHeight * (o.body.heightIn - d.body.heightIn) +
      (k.postWeight * (o.body.weightLb - d.body.weightLb)) / 10 +
      (k.postStrength * (o.body.strength - d.body.strength)) / 10;
  else size = -k.reach[m] * reachEdge(o, d);
  return toProb(
    logit(k.base[m]) +
      k.skill * skill(o, m) +
      k.level[l] +
      size +
      (isSignature(o, m) ? k.signature : 0) +
      (JUMPERS.has(m) ? k.creation * o.ratings.creation : 0) +
      (factor ? netFactor(o, d) : 0),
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
export function pOffRebound(
  o: Profile,
  d: Profile,
  m: Move,
  blocked: boolean,
  factor = true,
): number {
  const r = PARAMS.rebound;
  return toProb(
    logit(blocked ? r.blocked : r.base[m]) +
      r.skill * (o.ratings.offReb - d.ratings.defReb) -
      r.leap * leapEdge(o, d) +
      (factor ? PARAMS.scalabrineSide * netFactor(o, d) : 0),
  );
}

/** Chances that the Scalabrine factor shifts, without it: for tagging the rolls it decided. */
export interface PlainTable {
  turnover: number;
  make: Record<Move, Record<Level, number>>;
  offReb: Record<Move, number>;
  offRebBlocked: number;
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
  /** The Scalabrine factor working for the offense: positive, negative, or 0. */
  factor: number;
  /** Only when the factor doesn't cancel and the caller wants tags. */
  plain: PlainTable | null;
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

export function buildTable(o: Profile, d: Profile, withPlain = false): Table {
  const moveP = moveWeights(o, d);
  let cum = 0;
  const moveCum = CHOSEN_MOVES.map((m) => (cum += moveP[m]));
  const factor = netFactor(o, d);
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
    factor,
    plain:
      withPlain && factor !== 0
        ? {
            turnover: pTurnover(o, d, false),
            make: perMove((m) => byLevel((l) => pMake(o, d, m, l, false))),
            offReb: perMove((m) => pOffRebound(o, d, m, false, false)),
            offRebBlocked: pOffRebound(o, d, "drive", true, false),
          }
        : null,
  };
}
