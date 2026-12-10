/**
 * Every number the simulation uses, in one place (model spec, section 5). These are starting
 * values: calibration (section 6) may change them, and any change that can move an outcome
 * bumps MODEL_VERSION's minor number (ADR-012). Units: logits unless noted; athletic ratings
 * 0-100; sizes in inches and pounds.
 */
import type { ChosenMove, Level, Mental, Move, Rules } from "./types";

/** major: a rule changed. minor: an outcome can change. patch: nothing that changes outcomes. */
export const MODEL_VERSION = "0.9.0";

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
    /** Per 10 points of ball handling below and above an average player's (50). No box score
     * measures dribbling from the check, so these are judgment (0.4.0: "Shaq can't dribble"). */
    handleBelow: 0.4,
    handleAbove: 0.05,
    /** Turnover kinds are cosmetic and come from the game stream's own roll. */
    kinds: { strip: 0.35, "lost handle": 0.3, travel: 0.2, charge: 0.15 },
  },

  moveChoice: {
    /** A signature move's weight is multiplied by 1 + this. */
    signatureBoost: 0.5,
    /** The matchup lean is (value against this defender ÷ value against the usual one) to this
     * power, held between leanMin and leanMax. */
    lean: 1,
    leanMin: 0.67,
    leanMax: 1.5,
    /** Midrange shots split between pull-ups and fadeaways. */
    pullupShare: 0.7,
  },

  separation: {
    /** Per 10 points of (first step − defender lateral quickness); drives, pull-ups, threes,
     * floaters. Calibrated (C2): at 0.35 athletic wings out-shot far better real shooters. Cut
     * by a third in 0.4.0 with the skill weight. Raised in 0.7.0 (review: "we're underrating
     * speed/shiftiness"), to about where C2 still holds. */
    quickness: 0.17,
    creation: 0.07,
    /** Per 10 points of ball handling below and above an average player's (50), every move.
     * Judgment, set with C8 (review: "91% is too high"). An elite handle (shiftiness) counts
     * four times what it did before 0.7.0. */
    handleBelow: 0.8,
    handleAbove: 0.12,
    /** Post-ups and fadeaways start at the check, 20 feet out: the back-down is all dribbling,
     * so it needs the whole handle. */
    postHandleShare: 1,
    /** Per standard deviation of jumper threat: rim moves get this much more room for a
     * shooter (the defender has to play up) and jumpers this much less, and the reverse for a
     * player who can't shoot. */
    sag: 0.3,
    threatCap: 2,
    onBallDefense: 0.25,
    /** Per inch of the defender's reach edge. Kept in 0.8.0 when the other height weights were
     * cut: lower fails C2 (simulated shooting stops ranking like real shooting). */
    reach: 0.03,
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
    /** Per inch the shooter gets less high than the ones the blocker usually faced (reach + 0.15
     * × vertical). Calibrated against real blocks per inch (C4): lower fails it. */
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
    /** Per z of the move's shooting rating. 0.45 ranked shooters well (C2) but made a standard
     * deviation worth two to three times what it is in real shooting, so a +3 shooter made 69% of
     * contested threes. 0.33 keeps the ranks (C2) and halves that overshoot (C2, level). 0.35 since
     * 0.9.0 (ADR-017): the most tightly held weight, and the one that bought the most margin on
     * the closest targets (C10, C2's all-player rank) for the least change. */
    skill: 0.35,
    level: { open: 0.35, contested: 0, smothered: -0.45 } satisfies Record<Level, number>,
    /** How much of the defender's size edge reaches the shot, by how open it is: an open shot
     * means he was beaten and is trailing, so his height, reach and leap count for less. Only his
     * edge shrinks; a shooter who is bigger keeps his. Judgment (0.7.0). */
    sizeAtLevel: { open: 0.3, contested: 1, smothered: 1 } satisfies Record<Level, number>,
    /** On a signature move. 0.25 until 0.9.0 (ADR-017), cut with the skill weight's rise. */
    signature: 0.24,
    /** On jumpers (pull-ups, fadeaways, threes). 0 since calibration (C2): high-usage creators
     * aren't more accurate in real games; creation buys open looks, through separation. */
    creation: 0,
    /** On every shot but putbacks, per standard deviation of `creation` above average. 1-on-1
     * has no assists, so every shot is self-created, and a real shooting percentage was earned at
     * the player's own usage. A player who carried a big load has shown his shooting holds up
     * when he makes his own shot; a low-usage player gets nothing taken away, because he may
     * just not have been asked. C2 reads shooting before this step, as C1-C5 do before form.
     * Judgment (0.7.0, ADR-014). */
    selfCreation: 0.22,
    /** Per inch the defender gets higher than the ones the shooter usually faced, at the rim.
     * Judgment, halved in 0.8.0 (review: "we're giving too much weight to height"): real
     * defenses hunt bigs on switches, because they don't stop guards one-on-one. */
    rimLeap: 0.01,
    /** Post-ups: per inch, per 10 lb and per 10 points of strength the defender gives up to the
     * ones the shooter usually faced. Judgment, halved in 0.4.0: no box score measures them.
     * Weight and strength doubled back in 0.8.0 while height was cut elsewhere: a post-up is
     * power more than length (C8, Shaq). */
    postHeight: 0.03,
    postWeight: 0.1,
    postStrength: 0.1,
    /** Per inch of the defender's reach edge, on the shot. Judgment, halved in 0.8.0 with
     * `rimLeap`. */
    reach: byMove({
      drive: 0,
      post: 0,
      putback: 0,
      floater: 0.01,
      pullup: 0.005,
      three: 0.005,
      fadeaway: 0.0025,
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
    /** Lowered in 0.4.0: free-throw rate counts intentional fouls on poor free-throw shooters,
     * and fouls here only give the ball back. */
    foulDraw: 0.15,
    foulProne: 0.15,
  },

  /** Game-day form: for the whole game, each player's make chances move by one draw from a
   * normal with this standard deviation, in logits. Players have good and bad nights, and a
   * game to 11 is short, so a hot night beats a better player some of the time (second review:
   * "super stars should always win some games"). Judgment, set with C8. */
  form: { sd: 0.6 },

  /**
   * The mental ratings (ADR-013), in logits on a make chance for a rating of 100; a rating of 50
   * moves nothing, and lower ratings move the other way. Judgment, set with C10-C13 (model spec,
   * section 6). Raised by 40% in 0.7.0, the fight on defense by 60% (review: "Competitiveness
   * maybe?"), up to where C10 and C11 say skill still decides.
   */
  mental: {
    /** Trailing by `deficitCap` or more: his own shots lift ... */
    fightOffense: 0.42,
    /** ... and so does his defense, against the leader's. Most 11-0 games are runs where the
     * loser never gets the ball back, so this is the half that stops them. */
    fightDefense: 0.97,
    deficitCap: 4,
    /** When the game is on the line: the shooter's clutch ... */
    clutch: 0.49,
    /** ... and the defender's aura, against the shooter. */
    aura: 0.35,
    /** On the line: the leader has at least `late` points and the margin is `close` or less. */
    late: 8,
    close: 2,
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
    /** Per z of (offensive rebounding − the defender's defensive rebounding). Cut from 0.3 in
     * 0.7.0: real rebound rates are partly role (guards are told to get back, bigs to crash),
     * and 1-on-1 has no roles. Size still counts through `leap`. */
    skill: 0.2,
    /** Per inch of the offense's leap edge, measured from the whole league since 0.8.0
     * (`field`): rebound rates were earned against everyone, so a center's height was in his
     * rating once and in the edge again. */
    leap: 0.04,
    /** A miss at the rim that the offense rebounds becomes a putback this often. */
    putback: 0.6,
  },
} as const;

/** A typical NBA player: what everyone without curated mental ratings gets. */
export const TYPICAL_MENTAL: Mental = { competitiveness: 50, clutch: 50, aura: 50 };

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
