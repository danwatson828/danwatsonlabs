/**
 * What would flip a call: change one thing at a time, hold the rest, and find the nearest point
 * where another option is ahead (docs/nfl/methodology.md, "What would flip this call").
 *
 * Only the shipped fit is asked, so this says where the best option changes, not how sure that is.
 * Run or pass is never advice, so it has nothing to flip.
 */
import type { Action, Answer, Fourth } from "./fourth";
import {
  downText,
  fewestToGo,
  label,
  margin,
  mostTimeouts,
  moveBall,
  onDowns,
  other,
  played,
  playedTo,
  problems,
  spotText,
  stateOf,
  timeText,
  type Line,
  type Situation,
} from "./situation";
import { FLOOR } from "./summary";

export interface Flip {
  /** The changed input as the reader would say it: "4th and 5", "KC down 3". */
  change: string;
  action: Action;
  /** The situation with that one change made. */
  situation: Situation;
}

const HALF = 1800;
const MOST_SPREAD = 20;
const TO_GO = 15;

interface Input {
  /** Changes in one direction, nearest first. Null once it can't go any further. */
  directions: ((step: number) => Situation | null)[];
  steps: number[];
  say: (s: Situation) => string;
}

function inputs(s: Situation, line: Line): Input[] {
  const us = label(s, s.ball);
  const them = label(s, other(s.ball));
  const both = <T>(make: (sign: 1 | -1) => T) => [make(1), make(-1)];
  const out: Input[] = [];

  if (onDowns(s.moment)) {
    const { yardsToGo, yardsToGoal } = s;
    out.push({
      directions: both((sign) => (n) => {
        const to = yardsToGo + sign * n;
        // The cap is on moving out: a longer one can still get shorter.
        return to < fewestToGo(yardsToGoal) ||
          to > Math.min(yardsToGoal, Math.max(yardsToGo, TO_GO))
          ? null
          : { ...s, yardsToGo: to };
      }),
      // Every yard, so a jump past the line to gain never hides that only 4th and 1 flips it.
      steps: Array.from({ length: 30 }, (_, i) => i + 1),
      say: downText,
    });
    out.push({
      directions: both((sign) => (n) => {
        const moved = moveBall(s, yardsToGoal + sign * n);
        const there = moved.yardsToGoal === yardsToGoal + sign * n;
        return there && moved.yardsToGo === yardsToGo ? moved : null;
      }),
      steps: [2, 5, 10, 15, 20, 30, 40],
      say: (x) => (x.yardsToGoal === 50 ? "Ball at midfield" : `Ball at the ${spotText(x)}`),
    });
  }

  // In overtime another score is another stage of the game, not a small change.
  if (s.quarter < 5)
    out.push({
      // A better margin adds to this team's score, a worse one to the other's.
      directions: both((sign) => (n) => {
        const side = sign === 1 ? s.ball : other(s.ball);
        return { ...s, score: { ...s.score, [side]: s.score[side] + n } };
      }),
      steps: [1, 2, 3, 4, 5, 6, 7, 8, 11, 14],
      say: (x) => {
        const by = margin(x);
        return by === 0 ? "Tied" : `${us} ${by > 0 ? "up" : "down"} ${Math.abs(by)}`;
      },
    });

  const now = played(s);
  const sameHalf = (at: number) => Math.floor(at / HALF) === Math.floor(now / HALF);
  out.push({
    directions: both((sign) => (n) => {
      const at = now + sign * n;
      return at > 0 && sameHalf(at) ? playedTo(s, at) : null;
    }),
    steps: [30, 60, 120, 240, 420, 600, 900, 1200],
    say: timeText,
  });

  // From the deciding team's side, in half points like a real line.
  const ours = s.ball === "home" ? 1 : -1;
  const start = Math.round(2 * ours * line.spread) / 2;
  out.push({
    directions: both((sign) => (n) => {
      const to = start + sign * n;
      return Math.abs(to) > Math.max(MOST_SPREAD, Math.abs(start))
        ? null
        : { ...s, spread: ours * to || 0 };
    }),
    steps: [1, 2, 4, 7, 10, 14],
    say: (x) => {
      const by = ours * x.spread!;
      return by === 0 ? "Even teams" : `${by > 0 ? us : them} favored by ${Math.abs(by)}`;
    },
  });

  for (const side of [s.ball, other(s.ball)])
    out.push({
      directions: both((sign) => (n) => {
        const left = s.timeouts[side] + sign * n;
        return left < 0 || left > mostTimeouts(s)
          ? null
          : { ...s, timeouts: { ...s.timeouts, [side]: left } };
      }),
      steps: [1, 2, 3],
      say: (x) => {
        const left = x.timeouts[side];
        return `${label(s, side)} with ${left || "no"} timeout${left === 1 ? "" : "s"}`;
      },
    });
  return out;
}

const bestOf = (a: Answer) =>
  (Object.entries(a.values) as [Action, number | null][])
    .filter((x): x is [Action, number] => x[1] !== null)
    .sort((a, b) => b[1] - a[1])[0]![0];

/** How many situations to value between pauses, so a newer question can cut in. */
const AT_ONCE = 4;

/**
 * The nearest flip for each input, or null if `pause` says to stop. An input with no flip within
 * a realistic range is left out.
 */
export async function flips(
  answer: (s: Fourth) => Answer,
  s: Situation,
  line: Line,
  pause: () => Promise<boolean> = async () => true,
): Promise<Flip[] | null> {
  if (s.moment === 1 || s.moment === 2 || s.moment === 3) return [];
  const best = bestOf(answer(stateOf(s, line)));
  let asked = 0;
  let stopped = false;
  /** The option that's ahead there by enough to matter, or null if it's still the same one. */
  async function flipsTo(at: Situation): Promise<Action | null> {
    if (++asked % AT_ONCE === 0 && !(await pause())) stopped = true;
    if (stopped) return null;
    const a = answer(stateOf(at, line));
    const now = bestOf(a);
    return now !== best && a.values[now]! - (a.values[best] ?? 0) >= FLOOR ? now : null;
  }

  const found: Flip[] = [];
  for (const { directions, steps, say } of inputs(s, line)) {
    let nearest: { step: number; flip: Flip } | undefined;
    for (const move of directions) {
      let before = 0;
      for (const step of steps) {
        if (stopped) return null;
        if (nearest && step >= nearest.step) break;
        const at = move(step);
        if (!at) break;
        if (problems(at).length) continue;
        let action = await flipsTo(at);
        if (!action) {
          before = step;
          continue;
        }
        // It flips somewhere since the last step, so close in on where.
        let there = { step, at };
        while (there.step - before > (step > 60 ? 15 : 1)) {
          const middle = Math.floor((before + there.step) / 2);
          const between = move(middle);
          const to = between && !problems(between).length ? await flipsTo(between) : null;
          if (to) {
            action = to;
            there = { step: middle, at: between! };
          } else before = middle;
        }
        nearest = {
          step: there.step,
          flip: { change: say(there.at), action, situation: there.at },
        };
        break;
      }
    }
    if (stopped) return null;
    if (nearest) found.push(nearest.flip);
  }
  return found;
}
