/**
 * When not to trust the answer: overtime until the next score wins, and one-score games in the
 * last 2:15. Those overtime ranges missed too often (docs/evals/nfl-overtime-v0.md). Late in a game, the model's known
 * mistakes there are in docs/evals/nfl-win-probability-v0.md ("Known limits"), and what they do to
 * a punt is in docs/evals/nfl-fourth-down-outcomes-v0.md ("A problem in the win probability model").
 */
import type { Fourth } from "./fourth";

export const ONE_SCORE = 8;
/**
 * The two-minute warning, and the plays that can end on either side of it. pipelines/nfl/agree.py has
 * the same number for coach grades and past games.
 */
export const LATE = 135;
const TWO_MINUTES = 120;
/** A snap takes 5 to 10 seconds, so from here the next state can have under ten left. */
export const LAST_SNAPS = 20;

export interface Warning {
  title: string;
  reasons: string[];
}

const GIVES: Record<string, string> = { 4: "a punt", kickoff: "kicking deep" };

/**
 * The rules settle these tries, whatever the model thinks of the drives that follow. Behind by 2, a
 * kick still loses. Level, any point wins, so the likelier one is right.
 */
const settled = (s: Fourth) => s.moment === "try" && (s.scoreDiff === -2 || s.scoreDiff === 0);

function overtimeWarning(s: Fourth): Warning | null {
  // Once the next score wins, the ranges passed their test.
  if (settled(s) || (s.moment !== "try" && s.possession === 3)) return null;
  const reasons = [
    "Few games have been played under today's overtime rules, so the model works from how drives end late in the fourth quarter. In simulated games its ranges missed the truth too often until the next score wins.",
  ];
  if (s.moment !== "try" && s.possession === 1)
    reasons.push(
      "A field goal on the first possession may be worth a little less than shown. In simulated games the model had it about 2 points too high.",
    );
  if (s.moment !== "try" && s.scoreDiff <= -6)
    reasons.push(
      "The model is probably too hopeful about a team that needs a touchdown and is already close.",
    );
  return { title: "Weak spot: overtime", reasons };
}

export function warningFor(s: Fourth): Warning | null {
  if (s.quarter === 5) return overtimeWarning(s);
  if (s.quarter !== 4 || s.secondsLeft > LATE || Math.abs(s.scoreDiff) > ONE_SCORE) return null;
  const reasons = [
    s.scoreDiff < 0
      ? "The model probably gives a trailing team too much hope after it gives up the ball, most of all with timeouts left. That makes " +
        `${GIVES[String(s.moment ?? 4)] ?? "giving the ball up"} look better than it is.`
      : "The model is probably too kind to a team that trails late without the ball, so a lead can be safer than it looks here." +
        (s.scoreDiff === 0 ? " A go-ahead field goal may be worth more than shown." : ""),
  ];
  if (s.secondsLeft > TWO_MINUTES)
    reasons.push(
      "The play can end just before or just after the two-minute warning, and the model makes too much of which.",
    );
  if (s.secondsLeft <= LAST_SNAPS)
    reasons.push(
      "With under 10 seconds left and a long way to go, the model gives a trailing team with the ball about a 7% chance. Teams in that spot won about 2% of the time.",
    );
  return { title: "Weak spot: close game, last 2:15", reasons };
}
