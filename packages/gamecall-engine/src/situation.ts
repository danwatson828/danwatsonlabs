/** What the reader sets, whether it can happen, and how to say it. */
import type { Fourth, Roof } from "./fourth";

export interface Situation {
  /** Points ahead. Negative: behind. */
  margin: number;
  quarter: 1 | 2 | 3 | 4;
  /** Time left in the quarter. */
  minutes: number;
  seconds: number;
  yardsToGoal: number;
  yardsToGo: number;
  timeouts: number;
  opponentTimeouts: number;
  secondHalfKick: "us" | "them";
  place: "home" | "away" | "neutral";
  roof: Roof;
  /** Points favored by before the game. Negative: underdog. */
  favoredBy: number;
}

export const DEFAULT: Situation = {
  margin: 0,
  quarter: 3,
  minutes: 8,
  seconds: 0,
  yardsToGoal: 45,
  yardsToGo: 2,
  timeouts: 3,
  opponentTimeouts: 3,
  secondHalfKick: "us",
  place: "home",
  roof: "outdoors",
  favoredBy: 0,
};

const QUARTER = 900;
/** A series starts at the 1 or farther out and needs ten yards, so no line to gain is closer. */
const FARTHEST_LINE = 89;

/** Why this can't happen, in plain words. Empty when it can. */
export function problems(s: Situation): string[] {
  const why: string[] = [];
  const whole = (x: number, low: number, high: number) =>
    Number.isInteger(x) && x >= low && x <= high;
  const clock = s.minutes * 60 + s.seconds;
  if (!Number.isInteger(s.minutes) || s.minutes < 0 || !Number.isInteger(s.seconds))
    why.push("The clock needs whole minutes and seconds.");
  else if (s.seconds < 0 || s.seconds > 59) why.push("Seconds run from 0 to 59.");
  else if (clock > QUARTER) why.push("A quarter is only 15 minutes long.");
  else if (clock === 0)
    why.push("At 0:00 the quarter is over, so there's no play left to call. Try 0:01 or more.");
  else if (clock === QUARTER && (s.quarter === 1 || s.quarter === 3))
    why.push("A half opens with a kickoff and three downs, so it can't be fourth down at 15:00.");

  if (!whole(s.yardsToGoal, 1, 99)) why.push("The ball has to be between the two goal lines.");
  else if (!whole(s.yardsToGo, 1, 99)) why.push("Fourth down needs at least 1 yard to go.");
  else if (s.yardsToGo > s.yardsToGoal)
    why.push(
      `It can't be 4th and ${s.yardsToGo} here: the goal line is only ${yards(s.yardsToGoal)} away. Use ${yards(s.yardsToGoal)} to go or fewer.`,
    );
  else if (s.yardsToGoal - s.yardsToGo > FARTHEST_LINE)
    why.push(
      `It can't be 4th and ${s.yardsToGo} this far back. A first down needs ten yards, so the line to gain is never inside a team's own 11. Use ${s.yardsToGoal - FARTHEST_LINE} yards to go or more.`,
    );
  if (!whole(s.timeouts, 0, 3) || !whole(s.opponentTimeouts, 0, 3))
    why.push("Each team has 0 to 3 timeouts.");
  if (!whole(s.margin, -99, 99)) why.push("The score has to be in whole points.");
  if (!(Math.abs(s.favoredBy) <= 40)) why.push("The point spread is out of range.");
  return why;
}

export function toFourth(s: Situation): Fourth {
  return {
    quarter: s.quarter,
    secondsLeft: s.minutes * 60 + s.seconds + (s.quarter % 2 ? QUARTER : 0),
    scoreDiff: s.margin,
    favoredBy: s.favoredBy,
    yardsToGoal: s.yardsToGoal,
    yardsToGo: s.yardsToGo,
    roof: s.roof,
    home: { home: 1, away: 0, neutral: 0.5 }[s.place],
    timeouts: s.timeouts,
    opponentTimeouts: s.opponentTimeouts,
    receivesSecondHalf: s.quarter <= 2 ? s.secondHalfKick === "us" : null,
  };
}

// --- In words ------------------------------------------------------------------------------------

export const yards = (n: number) => `${n} yard${n === 1 ? "" : "s"}`;

export const scoreText = (margin: number) =>
  margin === 0 ? "Tied" : margin > 0 ? `Up ${margin}` : `Down ${-margin}`;

export const spotText = (yardsToGoal: number) =>
  yardsToGoal === 50
    ? "Midfield"
    : yardsToGoal > 50
      ? `Own ${100 - yardsToGoal}`
      : `Opponent's ${yardsToGoal}`;

export const downText = (s: Pick<Situation, "yardsToGo" | "yardsToGoal">) =>
  `4th and ${s.yardsToGo === s.yardsToGoal ? "goal" : s.yardsToGo}`;

export function strengthText(favoredBy: number): string {
  const by = Math.abs(favoredBy);
  if (by < 1) return "Even teams";
  const side = favoredBy > 0 ? "favorite" : "underdog";
  if (by <= 3) return `Slight ${side}`;
  if (by <= 6.5) return side === "favorite" ? "Favorite" : "Underdog";
  return by <= 10 ? `Big ${side}` : `Heavy ${side}`;
}

export const clockText = (s: Pick<Situation, "minutes" | "seconds">) =>
  `${s.minutes}:${String(s.seconds).padStart(2, "0")}`;

export const situationText = (s: Situation) =>
  `${downText(s)} at ${spotText(s.yardsToGoal).replace(/^O|^M/, (c) => c.toLowerCase())}. ${scoreText(s.margin)}, ${clockText(s)} left in the ${["1st", "2nd", "3rd", "4th"][s.quarter - 1]}.`;
