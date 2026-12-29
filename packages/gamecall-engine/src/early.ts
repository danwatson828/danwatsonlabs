/**
 * First to third down: what a run or a pass has led to, and what each is worth.
 *
 * A play's possible results come from tables of real plays (pipelines/nfl/early.py). Each result
 * is worth the chance of winning it leaves: a new first down goes to the win probability model,
 * and anything short goes to the next down, where the team calls plays as teams usually do. A
 * series ends on fourth down with the best of a short version of go, field goal and punt.
 */
import { below, clamp } from "./curve";
import type { Side } from "./first-down";
import { flip } from "./first-down";
import type { Early, Fit } from "./fit";
import type { WinModel } from "./win";

const DISTANCES = [1, 2, 4, 6, 8, 10, 14];
const ZONES = [5, 10, 20];
const FIRST_GAIN = 4; // after lost, touchdown, incomplete and flag
/** Distances the later downs are worked out at. Between them it's a straight line. */
const NODES = [1, 3, 6, 10, 15, 25];
const STOPPED = 6; // seconds a play takes when the defense calls timeout
const WARNING = 120;
const UNHURRIED = 300;
const CLOCK_STEP = 60;
/** With less than this left, a team short of time kicks early rather than run out of downs. */
const LAST_KICK = 35;

export type Call = 0 | 1; // run, pass

/** A down in a series. The line to gain stays put, so it's how far the ball is from it. */
export interface Down {
  down: number;
  yardsToGo: number;
  yardsToGoal: number;
  seconds: number;
  timeouts: number;
  opponentTimeouts: number;
}

export interface Ending {
  result: "first_down" | "touchdown" | "turnover" | "return_touchdown" | "next_down" | "safety";
  chance: number;
  /** From the goal the offense is attacking, or from the other one after a turnover. */
  spot: number;
  incomplete: boolean;
}

export function endingsOf(fit: Early, call: Call, d: Down): Ending[] {
  const zone = below(ZONES, d.yardsToGoal);
  const shares = fit.chance[call]![d.down - 1]![below(DISTANCES, d.yardsToGo)]![zone]!;
  const all = shares.reduce((a, b) => a + b, 0);
  const out: Ending[] = [];
  const add = (result: Ending["result"], chance: number, spot: number, incomplete = false) =>
    chance > 0 && out.push({ result, chance, spot, incomplete });

  const lost = shares[0]! / all;
  const taken = 100 - (d.yardsToGoal - fit.lost[call]!);
  add("turnover", lost * (1 - fit.returned[call]!), taken >= 100 ? 80 : Math.max(taken, 1));
  add("return_touchdown", lost * fit.returned[call]!, 0);
  add("touchdown", shares[1]! / all, 0);
  add("next_down", shares[2]! / all, d.yardsToGoal, true);
  add("first_down", shares[3]! / all, clamp(d.yardsToGoal - fit.flag, 1, 99));
  fit.gain.forEach((gain, i) => {
    const chance = shares[FIRST_GAIN + i]! / all;
    const spot = d.yardsToGoal - gain;
    // Far out a touchdown is a long gain. Close in it has its own share, so a gain stops short.
    if (spot <= 0 && zone === ZONES.length) return add("touchdown", chance, 0);
    if (spot >= 100) return add("safety", chance, 0);
    add(gain >= d.yardsToGo ? "first_down" : "next_down", chance, Math.max(spot, 1));
  });
  return out;
}

/** What the last down of a series needs from the fourth-down models. */
export interface LastDown {
  converts: (d: Down) => number;
  makes: (d: Down) => number | null;
  /** Where the other team starts after a punt, on average. */
  puntsTo: (yardsToGoal: number) => number;
  pace: (d: Down) => number;
}

export function earlyDowns(fit: Fit, win: WinModel, mine: Side, last: LastDown) {
  const { early } = fit;
  const known = new Map<string, number>();

  const sideOf = (d: Down): Side => ({
    ...mine,
    timeouts: d.timeouts,
    opponentTimeouts: d.opponentTimeouts,
  });

  /** The clock and timeouts after a play that didn't score or lose the ball. */
  function after(d: Down, call: Call, incomplete: boolean) {
    const pace = last.pace(d);
    if (!incomplete && pace === 7 && d.opponentTimeouts > 0)
      return {
        seconds: Math.max(d.seconds - STOPPED, 0),
        timeouts: d.timeouts,
        opponentTimeouts: d.opponentTimeouts - 1,
      };
    const [run, pass, stopped] = early.seconds[pace] as [number, number, number];
    // With time to spare, a run and a completed pass share a clock. They differ by a few seconds,
    // and one branch in place of two makes a series much quicker to work out.
    const running = d.seconds > UNHURRIED ? (run + pass) / 2 : call === 0 ? run : pass;
    let seconds = d.seconds - (incomplete ? stopped : running);
    if (d.seconds > WARNING && seconds < WARNING)
      seconds = Math.max(seconds, Math.min(WARNING, d.seconds - STOPPED));
    return {
      seconds: Math.max(Math.round(seconds), 0),
      timeouts: d.timeouts,
      opponentTimeouts: d.opponentTimeouts,
    };
  }

  // Working out what follows a touchdown takes most of the time, and many branches score at nearly
  // the same moment. With time to spare it changes smoothly, so it's read between a few clocks.
  const scores = new Map<string, number>();
  function touchdown(side: Side, seconds: number): number {
    if (seconds < UNHURRIED) return win.touchdown(side, seconds);
    const low = Math.floor(seconds / CLOCK_STEP) * CLOCK_STEP;
    const at = (clock: number) => {
      const key = `${Object.values(side).join()}|${clock}`;
      let value = scores.get(key);
      if (value === undefined) scores.set(key, (value = win.touchdown(side, clock)));
      return value;
    };
    const t = (seconds - low) / CLOCK_STEP;
    return t === 0 ? at(low) : (1 - t) * at(low) + t * at(low + CLOCK_STEP);
  }

  const theirBall = (d: Down, seconds: number, spot: number) =>
    1 - win.firstDownsAt(flip(sideOf(d)), [seconds], [clamp(spot, 1, 99)])[0]!;

  function kick(d: Down): number | null {
    const good = last.makes(d);
    if (good === null) return null;
    const seconds = Math.max(d.seconds - fit.field_goal.seconds, 0);
    const other = flip(sideOf(d));
    return (
      good * (1 - win.kickoff({ ...other, diff: other.diff - 3 }, seconds)) +
      (1 - good) * theirBall(d, seconds, 100 - Math.max(d.yardsToGoal + 8, 20))
    );
  }

  function fourth(d: Down): number {
    const side = sideOf(d);
    const p = last.converts(d);
    const { stop } = fit.go;
    const room = d.yardsToGoal - d.yardsToGo;
    const seconds = Math.max(d.seconds - STOPPED, 0);
    const kept =
      room <= 0
        ? touchdown({ ...side, diff: side.diff + 6 }, Math.max(d.seconds - stop.touchdown, 0))
        : win.firstDownsAt(side, [seconds], [Math.max(room - 4, 1)])[0]!;
    const go = p * kept + (1 - p) * theirBall(d, seconds, 100 - d.yardsToGoal);
    const punt = theirBall(
      d,
      Math.max(d.seconds - fit.punt.seconds, 0),
      last.puntsTo(d.yardsToGoal),
    );
    return Math.max(go, punt, kick(d) ?? 0);
  }

  function at(d: Down): number {
    if (d.seconds <= 0) return win.firstDownsAt(sideOf(d), [0], [d.yardsToGoal])[0]!;
    const key = `${d.down}|${d.yardsToGo}|${d.yardsToGoal}|${d.seconds}|${d.timeouts}|${d.opponentTimeouts}`;
    let value = known.get(key);
    if (value === undefined) {
      if (d.down === 4) value = fourth(d);
      else {
        const passes = early.passes[last.pace(d)]![d.down - 1]![below(DISTANCES, d.yardsToGo)]!;
        value = (1 - passes) * worth(d, 0) + passes * worth(d, 1);
        if (d.seconds <= LAST_KICK) value = Math.max(value, kick(d) ?? 0);
      }
      known.set(key, value);
    }
    return value;
  }

  /** `at`, read off a few distances from the same line to gain. */
  function near(d: Down): number {
    const line = d.yardsToGoal - d.yardsToGo;
    const nodes = NODES.filter((n) => line + n <= 99);
    if (!nodes.length) nodes.push(Math.max(99 - line, 1));
    const value = (yardsToGo: number) => at({ ...d, yardsToGo, yardsToGoal: line + yardsToGo });
    const i = nodes.findIndex((n) => n >= d.yardsToGo);
    if (i === -1) return value(nodes[nodes.length - 1]!);
    if (i === 0 || nodes[i] === d.yardsToGo) return value(nodes[i]!);
    const [a, b] = [nodes[i - 1]!, nodes[i]!];
    const t = (d.yardsToGo - a) / (b - a);
    return (1 - t) * value(a) + t * value(b);
  }

  function worth(d: Down, call: Call): number {
    const side = sideOf(d);
    const ran = after(d, call, false);
    const ranSide = { ...side, timeouts: ran.timeouts, opponentTimeouts: ran.opponentTimeouts };
    const quick = Math.max(d.seconds - STOPPED, 0);
    let total = 0;
    const firsts: Ending[] = [];
    for (const e of endingsOf(early, call, d)) {
      if (e.result === "first_down") firsts.push(e);
      else if (e.result === "turnover") total += e.chance * theirBall(d, quick, e.spot);
      else if (e.result === "touchdown")
        total += e.chance * touchdown({ ...side, diff: side.diff + 6 }, quick);
      else if (e.result === "return_touchdown") {
        const them = flip(side);
        total += e.chance * (1 - touchdown({ ...them, diff: them.diff + 6 }, quick));
      } else if (e.result === "safety") {
        const them = flip(side);
        total += e.chance * (1 - win.kickoff({ ...them, diff: them.diff + 2 }, quick, true));
      } else {
        const clock = e.incomplete ? after(d, call, true) : ran;
        total +=
          e.chance *
          near({
            ...clock,
            down: d.down + 1,
            yardsToGo: d.yardsToGo - (d.yardsToGoal - e.spot),
            yardsToGoal: e.spot,
          });
      }
    }
    const values = win.firstDownsAt(
      ranSide,
      firsts.map(() => ran.seconds),
      firsts.map((e) => e.spot),
    );
    firsts.forEach((e, i) => (total += e.chance * values[i]!));
    return total;
  }

  return { worth, fourth };
}

/** How often teams pass here. */
export const passShare = (fit: Early, pace: number, down: number, yardsToGo: number) =>
  fit.passes[pace]![down - 1]![below(DISTANCES, yardsToGo)]!;
