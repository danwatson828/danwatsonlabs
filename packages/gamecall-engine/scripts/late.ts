/**
 * The last two minutes of past games, for value.ts and plays.ts. Each version of the models has a
 * table for every season's rules, written and explained by pipelines/nfl/coaches/endings.py.
 */
import { readFileSync } from "node:fs";
import type { Ending } from "../src/ending";

const ONE_SCORE = 8;
const MOST = Math.log(0.998 / 0.002);

export interface Late {
  shape: [number, number, number, number, number];
  /** Whole steps to 1 in log odds. */
  step: number;
  /** Intercept, slope and spread. */
  weights: [number, number, number];
  /** Files of log odds, with `{fold}` and `{season}` to fill in. The answer is table + plus - less. */
  table: string;
  plus?: string;
  less: string | null;
}

/** Halves go to the even number, as in Python. */
const round = (x: number) => {
  const r = Math.round(x);
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
};
const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high);

export function endingsFor(late: Late) {
  const [times, field, timeouts, , leads] = late.shape;
  const [start, slope, spread] = late.weights;
  // Rows come season by season, so only a few tables are in use at once.
  const files = new Map<string, Int16Array>();
  const open = (name: string | null | undefined, season: number, fold: number) => {
    if (!name) return null;
    const path = name.replace("{fold}", String(fold)).replace("{season}", String(season));
    let table = files.get(path);
    if (table) files.delete(path);
    else {
      const bytes = readFileSync(path);
      table = new Int16Array(new Uint8Array(bytes).buffer);
      if (table.length !== times * field * timeouts * timeouts * leads)
        throw new Error(`${path} has the wrong size`);
    }
    files.set(path, table);
    if (files.size > 16) files.delete(files.keys().next().value!);
    return table;
  };

  return (season: number, fold: number): Ending => {
    const table = open(late.table, season, fold)!;
    const plus = open(late.plus, season, fold);
    const less = open(late.less, season, fold);
    return {
      chance(s, seconds, yardsToGoal) {
        const t = clamp(round(seconds), 0, times - 1);
        const y = clamp(round(yardsToGoal), 1, field) - 1;
        const at =
          (((t * field + y) * timeouts + s.timeouts) * timeouts + s.opponentTimeouts) * leads +
          s.diff +
          ONE_SCORE;
        const x = (table[at]! + (plus ? plus[at]! - less![at]! : 0)) / late.step;
        const m = start + slope * clamp(x, -MOST, MOST) + (spread * s.favored) / 10;
        return 1 / (1 + Math.exp(-m));
      },
    };
  };
}
