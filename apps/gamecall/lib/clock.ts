/**
 * Running the clock late. With the ball and behind: nfl.clock, from the last-two-minutes model.
 * Third-down rates: nfl.third_down. Time left after a stop: @dwl/gamecall-engine.
 * docs/evals/nfl-clock-v0.md
 */
import data from "../../../data/nfl/gamecall/clock.json";
import third from "../../../data/nfl/gamecall/third-down.json";

export const TIMES: readonly number[] = data.times;
export const SPOTS: readonly number[] = data.spots;
export const NEXT = data.next as [down: number, toGo: number][];
export const BEHIND: readonly number[] = data.behind;
export const TIMEOUTS = [0, 1, 2, 3] as const;
export type Move = "timeout" | "hurry" | "spike" | "wait";

export interface Spot {
  behind: number;
  /** Which of NEXT. */
  next: number;
  yards: number;
}

/** Tenths of a point of win chance: closer than this barely matters. */
const CLOSE = 10;
const AGREE = 0.9;

export interface Call {
  move: Move;
  /** Chance of winning, 0 to 100. */
  chance: number;
  /** Points better than the next best choice. */
  by: number;
  clear: boolean;
}

export function callOf(at: Spot, timeouts: number, seconds: number): Call {
  const time = data.times.indexOf(seconds);
  const spot = data.spots.indexOf(at.yards);
  if (time < 0 || spot < 0 || !NEXT[at.next] || !data.behind.includes(at.behind))
    throw new Error("not on the card");
  const own = (at.behind * NEXT.length + at.next) * data.spots.length + spot;
  const i = (own * TIMEOUTS.length + timeouts) * data.times.length + time;
  const gap = data.gap[i]!;
  return {
    move: data.choices[data.best[i]!] as Move,
    chance: data.chance[i]! / 10,
    by: gap / 10,
    clear: gap >= CLOSE && data.agree[i]! / data.refits >= AGREE,
  };
}

export const TO_GO: readonly number[] = third.toGo;
export function thirdDown(toGo: number) {
  const i = third.toGo.indexOf(toGo);
  if (i < 0) throw new Error("not on the card");
  const one = (c: typeof third.run) => ({
    converts: c.converts[i]!,
    low: c.low[i]!,
    high: c.high[i]!,
    lost: c.lost,
    stops: c.stops,
  });
  return { run: one(third.run), throw: one(third.throw) };
}
export const PLAYS = third.run.plays + third.throw.plays;
