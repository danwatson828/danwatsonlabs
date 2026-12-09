/**
 * How each move looks on the stage: where the shooter goes, how high he jumps, how far he leans,
 * and how the ball flies. The characters themselves never change (components/caricature.tsx);
 * this file only moves them. Presentation only: it reads a beat and never touches an outcome.
 * Units are stage units (inches); up is negative y.
 */
import type { Beat } from "./beats";
import { DUNK_HEIGHT_IN } from "./callouts";

export type Style =
  "dunk" | "layup" | "post" | "floater" | "pullup" | "fadeaway" | "three" | "putback" | "none";

const SHOTS = new Set<Beat["kind"]>(["make", "miss", "block", "foul"]);

/** Which animation a beat gets. A big man's drive is a dunk unless he simply misses it. */
export function styleOf(beat: Beat, heightIn: number): Style {
  if (!SHOTS.has(beat.kind) || !beat.move) return "none";
  if (beat.move === "drive")
    return heightIn >= DUNK_HEIGHT_IN && beat.kind !== "miss" ? "dunk" : "layup";
  return beat.move;
}

/**
 * One player's motion for a phase: a step along the floor (+ toward the basket), a jump (negative
 * is up), and a lean in degrees (+ is forward, toward whoever he faces).
 */
export interface Motion {
  dx: number;
  jump: number;
  tilt: number;
}

export interface Choreography {
  style: Style;
  o: Motion;
  d: Motion;
  /** How high the ball's flight bows above a straight line (negative is up). 0: carried. */
  arc: number;
  /** The ball spins in the air. */
  spin: boolean;
  /** Motion lines behind the shooter. */
  speed: boolean;
  /** A ring behind the shooter on a signature move. */
  aura: boolean;
  /** The rim rattles, the net snaps, the whole picture shakes. */
  rimShake: boolean;
  netSnap: boolean;
  shake: boolean;
}

const STILL: Motion = { dx: 0, jump: 0, tilt: 0 };

/** Per style, the move itself (phase 1): shooter, defender, and the ball's arc. */
const FLIGHT: Record<Exclude<Style, "none">, { o: Motion; d: Motion; arc: number }> = {
  dunk: { o: { dx: 0, jump: 0, tilt: 10 }, d: { dx: 0, jump: -10, tilt: -8 }, arc: 0 },
  layup: { o: { dx: 0, jump: -30, tilt: 8 }, d: { dx: 6, jump: -14, tilt: 0 }, arc: -26 },
  post: { o: { dx: 20, jump: -18, tilt: 6 }, d: { dx: 6, jump: -10, tilt: -4 }, arc: -46 },
  floater: { o: { dx: 12, jump: -18, tilt: 4 }, d: { dx: 0, jump: -16, tilt: 0 }, arc: -100 },
  pullup: { o: { dx: 0, jump: -26, tilt: 0 }, d: { dx: -4, jump: -8, tilt: 0 }, arc: -64 },
  fadeaway: { o: { dx: -18, jump: -24, tilt: -14 }, d: { dx: -10, jump: -12, tilt: 8 }, arc: -82 },
  three: { o: { dx: 0, jump: -16, tilt: 0 }, d: { dx: -6, jump: -10, tilt: 0 }, arc: -120 },
  putback: { o: { dx: 0, jump: -34, tilt: 6 }, d: { dx: 0, jump: -12, tilt: 0 }, arc: -12 },
};

/** Moves that run at the rim: the shooter goes to a spot by the basket, not a step. */
const TO_RIM = new Set<Style>(["dunk", "layup", "putback"]);

export interface Spot {
  x: number;
  y: number;
}

/**
 * The choreography for one phase of one beat. `o` and `d` are where the shooter and defender
 * stand by default. Rim moves end with the shooter's feet at `rimX`, and a dunk jumps `dunkJump`:
 * the jump that puts his hand above the rim.
 */
export function choreograph(
  beat: Beat,
  phase: number,
  heightIn: number,
  at: { o: Spot; d: Spot; rimX: number; dunkJump: number },
): Choreography {
  const style = styleOf(beat, heightIn);
  const none: Choreography = {
    style,
    o: STILL,
    d: STILL,
    arc: -64,
    spin: false,
    speed: false,
    aura: false,
    rimShake: false,
    netSnap: false,
    shake: false,
  };
  if (style === "none") return none;
  const f = FLIGHT[style];
  const signature = beat.tags.includes("signature");
  const made = beat.kind === "make";

  // Rim moves end at the basket: the step is however far that is.
  const rimStep = (gap: number) => Math.max(0, at.rimX - gap - at.o.x);
  const o1: Motion = TO_RIM.has(style)
    ? {
        ...f.o,
        dx: rimStep(style === "dunk" ? 0 : 26),
        jump: style === "dunk" ? at.dunkJump : f.o.jump,
      }
    : f.o;
  // On a rim move the defender ends up under the shooter, a step back toward the floor; if he
  // blocks it, he's between the shooter and the rim, in the air.
  const block = beat.kind === "block";
  const d1: Motion = TO_RIM.has(style)
    ? block
      ? { dx: at.o.x + o1.dx + 18 - at.d.x, jump: -34, tilt: 10 }
      : { ...f.d, dx: Math.min(0, at.o.x + o1.dx - 16 - at.d.x) }
    : block
      ? { ...f.d, jump: Math.min(f.d.jump, -30) }
      : f.d;

  if (phase === 0) {
    // The setup. A post-up backs into the defender; a fadeaway and a three start a step out.
    if (style === "post")
      return { ...none, o: { dx: 10, jump: 0, tilt: 8 }, d: { dx: 6, jump: 0, tilt: -6 } };
    if (style === "three" || style === "fadeaway")
      return { ...none, o: { dx: -6, jump: 0, tilt: 0 } };
    return none;
  }

  if (phase === 1)
    return {
      ...none,
      o: o1,
      d: d1,
      arc: f.arc,
      spin: style === "three" || style === "floater" || style === "fadeaway",
      speed: style === "dunk" || style === "layup",
      aura: signature,
    };

  // The result. A made dunk hangs on the rim; everything else lands where it took off.
  const hang = style === "dunk" && made;
  return {
    ...none,
    o: hang
      ? { dx: o1.dx, jump: o1.jump + 10, tilt: 0 }
      : { dx: o1.dx, jump: 0, tilt: made ? 0 : o1.tilt / 2 },
    d: hang
      ? { dx: d1.dx, jump: 0, tilt: -18 }
      : { dx: d1.dx, jump: 0, tilt: beat.kind === "block" ? 0 : d1.tilt / 2 },
    spin: beat.kind === "block",
    rimShake: hang || beat.kind === "miss",
    netSnap: made,
    shake: hang || beat.kind === "block",
  };
}
