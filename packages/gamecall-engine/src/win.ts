/**
 * The chance of winning from any state a regulation fourth down can lead to. A port of
 * pipelines/nfl/wp/engine.py for the current regular season's rules.
 */
import { below } from "./curve";
import { mix, mixes } from "./ending";
import { firstDownModel, flip, kneelsOut, type Side } from "./first-down";
import type { Fit, Kicks } from "./fit";
import { overtime } from "./overtime";

/** The season whose rules apply. 2026 results are sealed, so its kickoffs use 2025's returns. */
export const SEASON = 2026;
const HALF = 1800;
const LEAD_BINS = [3, 8, 16];
const TIME_BINS = [30, 60, 120, 180, 300, 600];
const [RECEIVED, RECOVERED, RETURN_TD, KICKING_TD] = [0, 1, 2, 3];

/** One received kick, at the average start and time. */
function averaged({ result, start, seconds, chance }: Kicks): Kicks {
  const got = result.flatMap((r, i) => (r === RECEIVED ? [i] : []));
  const mean = (of: number[]) =>
    got.reduce((a, i) => a + chance[i]! * of[i]!, 0) / got.reduce((a, i) => a + chance[i]!, 0);
  return { result: [RECEIVED], start: [mean(start)], seconds: [mean(seconds)], chance: [1] };
}

/** Reads a table of overtime chances. The two teams' chances add up to one. */
function lookUp({ favored, chance }: NonNullable<Fit["overtime_start"]>, by: number): number {
  const x = Math.min(Math.abs(by), favored[favored.length - 1]!);
  const i = Math.min(
    favored.findLastIndex((v) => v <= x),
    favored.length - 2,
  );
  const share = (x - favored[i]!) / (favored[i + 1]! - favored[i]!);
  const p = chance[i]! * (1 - share) + chance[i + 1]! * share;
  return by < 0 ? 1 - p : p;
}

export function winModel(fit: Fit) {
  const usual = firstDownModel(fit.first_down);
  const { ending } = fit;
  const firstDowns: typeof usual = (s, seconds, yards, out) => {
    usual(s, seconds, yards, out);
    if (!ending) return;
    for (let i = 0; i < out.length; i++) {
      const [t, y] = [seconds[i]!, yards[i]!];
      if (mixes(s, t) && !kneelsOut(s, t, y)) out[i] = mix(ending, out[i]!, s, t, y);
    }
  };
  const { extra_point: made, two_point: two } = fit;
  const typicalKick = averaged(fit.kickoffs.normal);
  // Many results lead to the same kickoff or the same end of a half, so each is worked out once.
  const known = new Map<string, number>();
  const once = (key: string, work: () => number) => {
    let v = known.get(key);
    if (v === undefined) known.set(key, (v = work()));
    return v;
  };
  const name = (s: Side) =>
    `${s.firstHalf}|${s.diff}|${s.favored}|${s.home}|${s.timeouts}|${s.opponentTimeouts}|${s.secondHalfBall}`;

  /** The half is over: the second-half kickoff, a result, or overtime. */
  function settle(s: Side): number {
    if (!s.firstHalf) {
      if (s.diff !== 0) return s.diff > 0 ? 1 : 0;
      return once(`ot|${s.favored}`, () =>
        fit.overtime_start
          ? lookUp(fit.overtime_start, s.favored)
          : overtime(fit, s.favored, SEASON).start,
      );
    }
    const receiver = {
      ...(s.secondHalfBall === 1 ? s : flip(s)),
      firstHalf: false,
      timeouts: 3,
      opponentTimeouts: 3,
      secondHalfBall: 0,
    };
    const value = kickoff(receiver, HALF);
    return s.secondHalfBall === 1 ? value : 1 - value;
  }

  function firstDownsAt(s: Side, seconds: number[], yards: number[]): Float64Array {
    const out = new Float64Array(seconds.length);
    if (seconds.every((t) => t > 0)) {
      firstDowns(s, seconds, yards, out);
      return out;
    }
    const over = settle(s);
    const on = seconds.flatMap((t, i) => (t > 0 ? [i] : []));
    const some = new Float64Array(on.length);
    if (on.length)
      firstDowns(
        s,
        on.map((i) => seconds[i]!),
        on.map((i) => yards[i]!),
        some,
      );
    out.fill(over);
    on.forEach((i, j) => (out[i] = some[j]!));
    return out;
  }

  /** Averaged over every way the kick can turn out. `s` is the receiving team's side. */
  function average(s: Side, seconds: number, kicks: Kicks): number {
    let total = 0;
    let weight = 0;
    const other = flip(s);
    for (const result of [RECEIVED, RECOVERED, RETURN_TD, KICKING_TD]) {
      const scored = result === RETURN_TD || result === KICKING_TD;
      const ways = kicks.result.flatMap((r, i) => (r === result ? [i] : []));
      if (!ways.length) continue;
      const mine = result === RECEIVED || result === RETURN_TD;
      const side = mine ? s : other;
      const left = ways.map((i) => Math.max(seconds - kicks.seconds[i]!, 0));
      let values: ArrayLike<number>;
      if (scored) {
        const after = { ...side, diff: side.diff + 6 };
        values = left.map(
          (t) =>
            made * thenKickOff(after, t, 1, true) + (1 - made) * thenKickOff(after, t, 0, true),
        );
      } else
        values = firstDownsAt(
          side,
          left,
          ways.map((i) => kicks.start[i]!),
        );
      ways.forEach((i, j) => {
        const p = kicks.chance[i]!;
        total += p * (mine ? values[j]! : 1 - values[j]!);
        weight += p;
      });
    }
    return total / weight;
  }

  /**
   * `s` is about to receive a kickoff. `nested` is the kickoff after a kick was returned for a
   * touchdown: too rare for its details to matter, so one average kick stands in for it.
   */
  function kickoff(s: Side, seconds: number, free = false, nested = false): number {
    if (seconds <= 0) return settle(s);
    return once(`${name(s)}|${seconds}|${free}|${nested}`, () => {
      const { normal, onside, free_kick, onside_rate } = fit.kickoffs;
      if (free) return average(s, seconds, free_kick);
      if (nested) return average(s, seconds, typicalKick);
      const value = average(s, seconds, normal);
      if (s.firstHalf || s.diff <= 0 || seconds > 600) return value;
      const chance = onside_rate[below(LEAD_BINS, s.diff)]![below(TIME_BINS, seconds)]!;
      if (chance <= 0) return value;
      return (1 - chance) * value + chance * average(s, seconds, onside);
    });
  }

  function thenKickOff(s: Side, seconds: number, points: number, nested = false): number {
    return 1 - kickoff(flip({ ...s, diff: s.diff + points }), seconds, false, nested);
  }

  /** `s` just scored a touchdown (its six points are in) and takes the better of the two tries. */
  function touchdown(s: Side, seconds: number): number {
    const { kick_one, go_two } = tries(s, seconds);
    return Math.max(kick_one, go_two);
  }

  /** The two tries after a touchdown, each on its own. */
  function tries(s: Side, seconds: number) {
    const [none, one, both] = [0, 1, 2].map((p) => thenKickOff(s, seconds, p)) as [
      number,
      number,
      number,
    ];
    return {
      none,
      both,
      kick_one: made * one + (1 - made) * none,
      go_two: two * both + (1 - two) * none,
    };
  }

  /** The two kickoffs, for the team kicking. */
  function kicks(s: Side, seconds: number) {
    const them = flip(s);
    return {
      deep: 1 - average(them, seconds, fit.kickoffs.normal),
      onside: 1 - average(them, seconds, fit.kickoffs.onside),
    };
  }

  return { firstDownsAt, kickoff, touchdown, tries, kicks };
}

export type WinModel = ReturnType<typeof winModel>;
