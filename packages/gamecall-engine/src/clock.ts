/**
 * The clock when a team with a lead runs the ball and punts. Arithmetic, not a model.
 * Measured on real games: docs/evals/nfl-clock-v0.md. Rules: NFL rulebook, Rule 4.
 */

/** Seconds a run takes, a run and the full play clock after it, and a punt. */
export const RUN = 5;
export const RUN_AND_WAIT = 44;
export const PUNT = 9;
const WARNING = 120;
/** A timeout that saves less than this is worth more in your pocket. */
const WORTH = 10;

/** The clock at the next snap after a run ends in bounds and nobody calls timeout. */
function nextSnap(seconds: number): number {
  const runs = seconds - RUN_AND_WAIT;
  if (seconds > WARNING && runs < WARNING) return Math.min(seconds - RUN, WARNING);
  return Math.max(runs, 0);
}

const punted = (seconds: number) => Math.max(seconds - PUNT, 0);

export interface StopPlan {
  /** Seconds left when the punt is down. */
  left: number;
  /** The downs to call timeout after. */
  after: number[];
}

/**
 * The defense's best use of its timeouts when the other team runs on every down through third, then
 * punts. A timeout is used only if it saves 10 seconds or more, or the game would end without it, and as
 * soon as it can be.
 */
export function stopPlan(seconds: number, down: 1 | 2 | 3, timeouts: number): StopPlan {
  const from = (t: number, d: number, n: number): StopPlan => {
    if (t <= 0) return { left: 0, after: [] };
    if (d > 3) return { left: punted(t), after: [] };
    const wait = from(nextSnap(t), d + 1, n);
    if (!n) return wait;
    const later = from(Math.max(t - RUN, 0), d + 1, n - 1);
    const stop = { left: later.left, after: [d, ...later.after] };
    if (stop.after.length > wait.after.length) {
      const saved = stop.left - wait.left;
      return saved >= WORTH || (saved > 0 && wait.left === 0) ? stop : wait;
    }
    return stop.left >= wait.left ? stop : wait;
  };
  return from(seconds, down, timeouts);
}

/** Seconds the other team gets after a third down fails and the leader punts. */
export function afterThird(seconds: number, theirTimeouts: number) {
  const incomplete = punted(seconds - RUN);
  const plan = stopPlan(seconds, 3, theirTimeouts);
  return { run: plan.left, incomplete, costs: plan.after.length > 0 };
}
