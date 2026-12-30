/**
 * The chance of winning in overtime, solved drive by drive. A port of
 * pipelines/nfl/wp/overtime.py for one set of rules: today's regular season, where both teams get
 * the ball, any score wins after that, and ten minutes without a winner is a tie (half a win).
 */
import { clamp } from "./curve";
import type { Fit } from "./fit";

type Table = Float64Array[]; // by time left, then spot
const STEP = 30;
const ROWS = 21; // 0 to 600 seconds
const SPOTS = Array.from({ length: 10 }, (_, i) => 5 + 10 * i);
const RAMPS = [15, 25, 35, 45, 60, 75, 90];
const [TD, FG, , NONE] = [0, 1, 2, 3] as const;
const [NORMAL, ANY_SCORE, NEEDS_TD, NEEDS_SCORE] = [0, 1, 2, 3] as const;
/** What a team can trail by on the drive that has to answer. */
export const DEFICITS: readonly number[] = [3, 6, 7, 8];
/** How long a regular-season overtime is. */
export const OVERTIME = (ROWS - 1) * STEP;
const TIMES = Array.from({ length: ROWS }, (_, i) => i);

function read(table: Table, seconds: number, spot: number): number {
  const i = clamp(seconds / STEP, 0, ROWS - 1);
  const j = clamp((spot - SPOTS[0]!) / 10, 0, 9);
  const i0 = Math.floor(i);
  const j0 = Math.floor(j);
  const j1 = Math.min(j0 + 1, 9);
  const row = (r: Float64Array) => r[j0]! * (1 - (j - j0)) + r[j1]! * (j - j0);
  return row(table[i0]!) * (1 - (i - i0)) + row(table[Math.min(i0 + 1, ROWS - 1)]!) * (i - i0);
}

/** By time left, for receiving a kickoff. */
function readTime(values: readonly number[], seconds: number): number {
  const i = clamp(seconds / STEP, 0, ROWS - 1);
  const i0 = Math.floor(i);
  return values[i0]! * (1 - (i - i0)) + values[Math.min(i0 + 1, ROWS - 1)]! * (i - i0);
}

/** 0 is the team that's favored by `favored`, and 1 is the other one. */
export type Who = 0 | 1;
export interface Overtime {
  /** Before the coin toss, for team 0. */
  start: number;
  /** A first down. `number` counts possessions from 1. `deficit` is 0 when level. */
  possession(who: Who, number: number, deficit: number, seconds: number, spot: number): number;
  /** About to receive a kickoff. */
  receiving(who: Who, number: number, deficit: number, seconds: number): number;
}

/** Solving takes longer than reading, and most questions in a row are about the same matchup. */
const solved = new WeakMap<Fit, Map<number, Overtime>>();
const KEPT = 40;

export function overtime(fit: Fit, favored: number, season: number): Overtime {
  let known = solved.get(fit);
  if (!known) solved.set(fit, (known = new Map()));
  let found = known.get(favored);
  if (!found) {
    if (known.size >= KEPT) known.clear();
    known.set(favored, (found = solve(fit, favored, season)));
  }
  return found;
}

function solve(fit: Fit, favored: number, season: number): Overtime {
  const d = fit.drives;
  const year = Math.min(season, d.last_season);
  const spreads = [favored, -favored];
  const sides = [0, 1] as const;

  /** How a drive ends, by time left, spot and outcome. */
  const endings = (need: number, spread: number) =>
    TIMES.map((t) =>
      SPOTS.map((spot) => {
        const near = (100 - spot) / 100;
        const range = clamp((45 - spot) / 20, 0, 1);
        const by = (k: number) => [k, k * near, k * range];
        const x = [
          near,
          ...RAMPS.map((k) => clamp((k - spot) / 10, 0, 1)),
          spread / 10,
          (year - 2010) / 10,
          ...by(need === ANY_SCORE || need === NEEDS_SCORE ? 1 : 0),
          ...by(need === NEEDS_TD ? 1 : 0),
          ...by(need === NEEDS_SCORE ? 1 : 0),
          ...by(Math.exp((-t * STEP) / 60)),
          ...by(Math.exp((-t * STEP) / 200)),
        ];
        const odds = d.coef.map((c, o) =>
          Math.exp(x.reduce((a, v, i) => a + v * c[i]!, d.intercept[o]!)),
        );
        const total = odds.reduce((a, b) => a + b, 0);
        return odds.map((v) => v / total);
      }),
    );
  const chances = [NORMAL, ANY_SCORE, NEEDS_TD, NEEDS_SCORE].map((n) =>
    spreads.map((s) => endings(n, s)),
  );

  const table = (cell: (t: number, spot: number) => number): Table =>
    TIMES.map((t) => Float64Array.from(SPOTS, (_, j) => cell(t, j)));
  /** Averages a value by time left over how long a drive takes. */
  const later = (values: ArrayLike<number>, outcome: number, t: number, spot: number) =>
    d.lengths[outcome]![spot]!.reduce((a, p, k) => a + p * values[Math.max(t - k - 1, 0)]!, 0);

  // Level, any score wins. Each time left depends only on less time left.
  const level = sides.map(() => table(() => 0.5));
  for (let t = 1; t < ROWS; t++) {
    const next = sides.map((me) =>
      SPOTS.map((_, j) => {
        const c = chances[ANY_SCORE]![me]![t]![j]!;
        let back = 0;
        d.lengths[NONE]![j]!.forEach((p, k) => {
          const theirs = level[1 - me]![Math.max(t - k - 1, 0)]!;
          let value = 0;
          for (let o = 0; o < 10; o++) value += (1 - theirs[o]!) * d.next_spots[j]![o]!;
          back += p * value;
        });
        return c[TD]! + c[FG]! + c[NONE]! * back;
      }),
    );
    sides.forEach((me) => level[me]![t]!.set(next[me]!));
  }

  const kicks = fit.kickoffs.normal;
  /** Receiving a kickoff, by time left. */
  const receive = (mine: Table, theirs: Table | null, touchdown: (t: number) => number) =>
    TIMES.map((t) =>
      kicks.result.reduce((total, result, i) => {
        const left = Math.max(t * STEP - kicks.seconds[i]!, 0);
        const p = kicks.chance[i]!;
        if (result === 0) return total + p * read(mine, left, kicks.start[i]!);
        if (result === 1)
          return total + p * (1 - (theirs ? read(theirs, left, kicks.start[i]!) : 1));
        return result === 2 ? total + p * touchdown(t) : total;
      }, 0),
    );
  const levelKick = sides.map((me) => receive(level[me]!, level[1 - me]!, () => 1));

  // The one drive to answer. A touchdown is followed by whichever try is worth more.
  const { extra_point: made, two_point: two } = fit;
  const answering = new Map(
    DEFICITS.map((deficit) => [
      deficit,
      sides.map((me) => {
        const tied = levelKick[1 - me]!.map((v) => 1 - v);
        const worth = (margin: number, t: number) => (margin === 0 ? tied[t]! : margin > 0 ? 1 : 0);
        const lead = 6 - deficit;
        const touchdown = TIMES.map((t) =>
          Math.max(
            made * worth(lead + 1, t) + (1 - made) * worth(lead, t),
            two * worth(lead + 2, t) + (1 - two) * worth(lead, t),
          ),
        );
        const value = table((t, j) => {
          if (t === 0) return 0;
          if (deficit === 3) {
            const c = chances[NEEDS_SCORE]![me]![t]![j]!;
            return c[TD]! + c[FG]! * later(tied, FG, t, j);
          }
          const c = chances[NEEDS_TD]![me]![t]![j]!;
          return (c[TD]! / (1 - c[FG]!)) * later(touchdown, TD, t, j);
        });
        return { drive: value, kick: receive(value, null, (t) => touchdown[t]!) };
      }),
    ]),
  );

  // The first possession.
  const first = sides.map((me) => {
    const answer = (k: number) => answering.get(k)![1 - me]!.kick.map((v) => 1 - v);
    const [six, seven, three] = [answer(6), answer(7), answer(3)];
    const scored = TIMES.map((t) => made * seven[t]! + (1 - made) * six[t]!);
    const theirs = SPOTS.map((_, o) => TIMES.map((t) => 1 - level[1 - me]![t]![o]!));
    const value = table((t, j) => {
      if (t === 0) return 0.5;
      const c = chances[NORMAL]![me]![t]![j]!;
      const back = theirs.reduce((a, v, o) => a + d.next_spots[j]![o]! * later(v, NONE, t, j), 0);
      return c[TD]! * later(scored, TD, t, j) + c[FG]! * later(three, FG, t, j) + c[NONE]! * back;
    });
    return { drive: value, kick: receive(value, level[1 - me]!, (t) => scored[t]!) };
  });
  const [mine, theirs] = first.map((f) => f.kick[ROWS - 1]!) as [number, number];
  const answer = (who: Who, deficit: number) => answering.get(deficit)![who]!;
  return {
    start: (mine + 1 - theirs) / 2,
    possession: (who, number, deficit, seconds, spot) =>
      read(
        deficit ? answer(who, deficit).drive : number === 1 ? first[who]!.drive : level[who]!,
        seconds,
        spot,
      ),
    receiving: (who, number, deficit, seconds) =>
      readTime(
        deficit ? answer(who, deficit).kick : number === 1 ? first[who]!.kick : levelKick[who]!,
        seconds,
      ),
  };
}
