/**
 * When a team by the goal line is better off not scoring yet, and the defense should let it. From
 * the last-two-minutes model: pipelines/nfl/no_score.py, docs/evals/nfl-no-score-v0.md.
 */
import data from "../../../data/nfl/gamecall/no-score.json";

export const TIMES: readonly number[] = data.times;
export const SPOTS: readonly number[] = data.spots;
export const DOWNS = [1, 2, 3] as const;
export const BEHIND = [0, 1, 2] as const;
export const THEIR_TIMEOUTS = [0, 1, 2, 3] as const;

export interface Spot {
  /** Points to make up: 0 is tied. */
  behind: (typeof BEHIND)[number];
  down: (typeof DOWNS)[number];
  yards: number;
}

/** Tenths of a point of win chance: closer than this is a toss-up. */
const CLOSE = 10;
/** A call is clear when at least this share of the refits agree. */
const AGREE = 0.9;

export interface Cell {
  call: "wait" | "score" | "even";
  /** Chance of winning, 0 to 100, playing on for a late kick or score. */
  wait: number;
  /** And after a touchdown on this play. */
  score: number;
}

export function cellOf(at: Spot, timeouts: number, seconds: number): Cell {
  const time = data.times.indexOf(seconds);
  const spot = data.spots.indexOf(at.yards);
  if (time < 0 || spot < 0) throw new Error("not on the card");
  const own = ((at.behind * 3 + at.down - 1) * 4 + timeouts) * data.spots.length + spot;
  const wait = data.play[own * data.times.length + time]!;
  const agree = data.agree[own * data.times.length + time]! / data.refits;
  const score = data.touchdown[(at.behind * 4 + timeouts) * data.times.length + time]!;
  const gap = wait - score;
  const sure = gap > 0 ? agree >= AGREE : 1 - agree >= AGREE;
  const call = Math.abs(gap) < CLOSE || !sure ? "even" : gap > 0 ? "wait" : "score";
  return { call, wait: wait / 10, score: score / 10 };
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export const scoreName = (behind: number) => (behind ? `Down ${behind}` : "Tied");
