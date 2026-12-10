/** Types for the Game to 11 engine. Spec: docs/gameto11/model-spec.md. */

export type Side = "a" | "b";
export type Window = "peak" | "career";
export type Confidence = "solid" | "some-gaps" | "thin";

/** The six moves a player chooses; a putback only follows an offensive rebound. */
export type ChosenMove = "drive" | "post" | "floater" | "pullup" | "fadeaway" | "three";
export type Move = ChosenMove | "putback";
export type Level = "open" | "contested" | "smothered";
export type TurnoverKind = "strip" | "lost handle" | "travel" | "charge";

/** Absolute measurements (inches, pounds) and athletic ratings on one all-time 0-100 scale. */
export interface Body {
  heightIn: number;
  weightLb: number;
  wingspanIn: number;
  standingReachIn: number;
  firstStep: number;
  lateralQuickness: number;
  vertical: number;
  strength: number;
  /** Ball handling: getting into a move off the dribble from the check, on the same scale. */
  handle: number;
}

/** Era-relative z-scores: 0 is average for the player's own seasons (ADR-009). */
export interface Ratings {
  finishing: number;
  midrange: number;
  three: number;
  creation: number;
  ballSecurity: number;
  offReb: number;
  defReb: number;
  hands: number;
  rimProtection: number;
  onBallDefense: number;
  foulDraw: number;
  foulProne: number;
}

/**
 * What box scores can't see, curated on one all-time 0-100 scale where 50 is a typical NBA
 * player (ADR-013). Each one only moves make chances, and only in certain moments of a game.
 */
export interface Mental {
  /** How hard he fights when he's behind: his shots and his defense lift as the deficit grows. */
  competitiveness: number;
  /** How he plays when the game is on the line (late and close): his own shots. */
  clutch: number;
  /** Presence that rattles the other player when the game is on the line: his opponent's shots. */
  aura: number;
}

export type BodyField = keyof Body;
export type MentalField = keyof Mental;
export type RatingField = keyof Ratings;
export type Field = BodyField | RatingField;

/** Shares of a player's own shots by kind. Sums to 1. */
export interface ShotMix {
  rim: number;
  post: number;
  floater: number;
  mid: number;
  three: number;
}

/**
 * What the engine needs about one player in one window. The export's full profile (with
 * source tags and display stats) is mapped to this by the app.
 */
export interface Profile {
  slug: string;
  name: string;
  window: Window;
  body: Body;
  ratings: Ratings;
  /** Uncertainty (one standard deviation) for fields that aren't measured exactly. */
  sd: Partial<Record<Field, number>>;
  shotMix: ShotMix;
  signatureMoves: ChosenMove[];
  /** Curated for legends and stars; everyone else is a typical player (TYPICAL_MENTAL). */
  mental: Mental;
  confidence: Confidence;
  /**
   * The body this player usually faced: the average for his era and position. His ratings were
   * earned against it, so the engine measures a matchup edge from it, never from his own body
   * (model spec, section 5).
   */
  opponent: Body;
  /**
   * The average body in his era across every position. Blocks, rebounds and finishes at the rim
   * were earned against the whole defense, so those edges are measured from it (ADR-015).
   */
  field: Body;
}

export type Tag =
  | "firstScore"
  | `run:${number}`
  | "leadChange"
  | "tied"
  | "gamePoint"
  | "winBy2"
  | "cap"
  | "shutoutAlive"
  | "signature"
  | "longShot";

interface EventBase {
  i: number;
  poss: number;
  off: Side;
  /** The score after this event: [a, b]. */
  score: [number, number];
  tags?: Tag[];
}

export type GameEvent =
  | (EventBase & { type: "check" })
  | (EventBase & { type: "clear" })
  | (EventBase & { type: "turnover"; kind: TurnoverKind; p: number })
  | (EventBase & { type: "move"; move: Move; signature: boolean; p: number; x: number; y: number })
  | (EventBase & { type: "separation"; level: Level; p: number })
  | (EventBase & {
      type: "shot";
      move: Move;
      pBlock: number;
      blocked: boolean;
      pFoul: number;
      foul: boolean;
      pMake: number;
      made: boolean;
      pts: number;
    })
  | (EventBase & { type: "rebound"; by: Side; offensive: boolean; p: number })
  | (EventBase & { type: "end"; winner: Side });

export interface Rules {
  to: number;
  winBy: number;
  cap: number;
  inside: number;
  outside: number;
  firstBall: Side;
}

export interface GameLog {
  modelVersion: string;
  dataVersion: string;
  a: { slug: string; window: Window };
  b: { slug: string; window: Window };
  seed: number;
  rules: Rules;
  events: GameEvent[];
  final: { winner: Side; score: [number, number]; possessions: number; safetyStop: boolean };
}

export interface MoveCount {
  attempts: number;
  made: number;
}

/** One game without its log: what the 10,000-game runs need. */
export interface GameResult {
  winner: Side;
  score: [number, number];
  possessions: number;
  possessionsBySide: [number, number];
  scoringPossessions: [number, number];
  safetyStop: boolean;
}
