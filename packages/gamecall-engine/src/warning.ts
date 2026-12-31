/**
 * When not to trust the answer: overtime until the next score wins, and most one-score games in the
 * last 2:15. Those ranges missed too often in simulated games (docs/evals/nfl-overtime-v0.md and
 * docs/evals/nfl-late-final-v0.md). The usual model's mistakes just before the last two minutes are
 * in docs/evals/nfl-win-probability-v0.md ("Known limits").
 */
import type { Fourth } from "./fourth";

export const ONE_SCORE = 8;
/**
 * The two-minute warning, and the plays that can end on either side of it. pipelines/nfl/agree.py has
 * the same number for coach grades and past games.
 */
export const LATE = 135;
const TWO_MINUTES = 120;

/** From here down, the late ranges were tested and some kinds of spot passed. */
const TESTED_FROM = 90;

/**
 * Late fourth downs whose ranges passed their test (docs/evals/nfl-late-final-v0.md): 1:30 or less
 * left, and tied, ahead or down 1 to 3. Null for every other late spot.
 */
export function lateKind(
  s: Pick<Fourth, "moment" | "quarter" | "secondsLeft" | "scoreDiff">,
): "level_or_ahead" | "down_a_field_goal" | null {
  const late = s.quarter === 4 && s.secondsLeft <= TESTED_FROM;
  if (!late || (s.moment ?? 4) !== 4 || s.scoreDiff > ONE_SCORE || s.scoreDiff < -3) return null;
  return s.scoreDiff >= 0 ? "level_or_ahead" : "down_a_field_goal";
}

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
  if (lateKind(s)) return null;
  return { title: "Weak spot: close game, last 2:15", reasons: lateReasons(s) };
}

function lateReasons(s: Fourth): string[] {
  const missed = "In simulated games, its ranges missed the truth too often";
  if (s.secondsLeft <= TESTED_FROM) {
    if (s.moment === "try") return [`${missed} on tries this late.`];
    if ((s.moment ?? 4) === 4) return [`${missed} for teams down 4 to 8 this late.`];
    return ["Its ranges haven't been tested on this kind of play this late."];
  }
  const reasons = [
    `The model for the last two minutes is only partly in use before 1:30. ${missed} here.`,
    s.scoreDiff < 0
      ? "It probably gives a trailing team too much hope after it gives up the ball, most of all with timeouts left. That makes " +
        `${GIVES[String(s.moment ?? 4)] ?? "giving the ball up"} look better than it is.`
      : "It's probably too kind to a team that trails late without the ball, so a lead can be safer than it looks here." +
        (s.scoreDiff === 0 ? " A go-ahead field goal may be worth more than shown." : ""),
  ];
  if (s.secondsLeft > TWO_MINUTES)
    reasons.push(
      "The play can end just before or just after the two-minute warning, and the model makes too much of which.",
    );
  return reasons;
}
