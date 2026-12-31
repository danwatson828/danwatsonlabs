/**
 * The last two minutes, from a model that plays them out snap by snap. A port of `Adjusted` and
 * `Mixed` in pipelines/nfl/endgame.py. Its answers come ready-made in a table, packed by
 * pipelines/nfl/endgame_pack.py: the shipped fit's, plus patterns that each refit adds its own
 * amounts of.
 */
import { clamp, expit } from "./curve";
import type { Side } from "./first-down";
import type { Fit } from "./fit";

const SECONDS = 120;
const ONE_SCORE = 8;
/** It comes in from nothing at 2:00 to half from 1:30, so answers don't jump. */
const EASE = 30;
const SHARE = 0.5;
/** A play or two can cross into the last two minutes from here. A little early, to be safe. */
const NEEDED_FROM = 300;

export interface Ending {
  /** The chance of winning at a first down, before it's mixed with the usual model's. */
  chance(s: Side, seconds: number, yardsToGoal: number): number;
}

interface Head {
  levels: number;
  low: number;
  step: number;
  shape: [number, number, number, number, number];
  seconds: number[];
  yards: number[];
  parts: number;
  fits: { weights: [number, number, number]; amounts: number[] }[];
}

const logit = (p: number) => Math.log(p / (1 - p));
/** Halves go to the even number, as in Python. */
const round = (x: number) => {
  const r = Math.round(x);
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
};

/** For each whole place: the knot before it and how far past that it is. */
function between(size: number, knots: number[]): [number, number][] {
  return Array.from({ length: size }, (_, x) => {
    let i = 0;
    while (i < knots.length - 2 && x >= knots[i + 1]!) i++;
    return [i, (x - knots[i]!) / (knots[i + 1]! - knots[i]!)];
  });
}

/** Unpacks an already gunzipped file: the shipped fit first, then every refit in order. */
export function readEndings(buffer: ArrayBuffer): Ending[] {
  const size = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Head;
  const { levels, low, step, shape, parts } = head;
  const [times, field, timeouts, , leads] = shape;
  const perYard = timeouts * timeouts * leads;
  const perSecond = field * perYard;
  // Each second is stored as the change from the one before.
  const shipped = new Uint8Array(buffer.slice(4 + size, 4 + size + times * perSecond));
  for (let i = perSecond; i < shipped.length; i++) shipped[i]! += shipped[i - perSecond]!;
  const patterns = new Int8Array(buffer, 4 + size + shipped.length);
  const perRow = head.yards.length * perYard;
  const perPart = head.seconds.length * perRow;
  const [second, yard] = [between(times, head.seconds), between(field, head.yards)];
  const odds = Float64Array.from({ length: levels + 1 }, (_, v) =>
    logit(clamp(v / levels, low, 1 - low)),
  );
  const most = logit(1 - low);

  return head.fits.map(({ weights: [start, slope, spread], amounts }) => {
    const moves = amounts.some((a) => a !== 0);
    return {
      chance(s, seconds, yardsToGoal) {
        const t = clamp(round(seconds), 0, SECONDS);
        const y = clamp(round(yardsToGoal), 1, field) - 1;
        const rest = (s.timeouts * timeouts + s.opponentTimeouts) * leads + s.diff + ONE_SCORE;
        let x = odds[shipped[t * perSecond + y * perYard + rest]!]!;
        if (moves) {
          const [i, u] = second[t]!;
          const [j, v] = yard[y]!;
          const from = i * perRow + j * perYard + rest;
          for (let k = 0; k < parts; k++) {
            const o = k * perPart + from;
            const here = (1 - v) * patterns[o]! + v * patterns[o + perYard]!;
            const next = (1 - v) * patterns[o + perRow]! + v * patterns[o + perRow + perYard]!;
            x += amounts[k]! * step * ((1 - u) * here + u * next);
          }
        }
        return expit(start + slope * clamp(x, -most, most) + (spread * s.favored) / 10);
      },
    };
  });
}

/** Gives each fit its ending. Both start with the shipped fit, then the refits in order. */
export function withEndings(fits: Fit[], endings: Ending[]): Fit[] {
  if (fits.length !== endings.length)
    throw new Error(`${fits.length} fits but ${endings.length} endings`);
  return fits.map((fit, i) => ({ ...fit, ending: endings[i]! }));
}

/** The ending's share of the mix, by seconds left in the game. */
const weight = (seconds: number) => SHARE * clamp((SECONDS - seconds) / EASE, 0, 1);

/** Whether the ending has a say. Not where kneeling settles it: that's certain already. */
export const mixes = (s: Side, seconds: number) =>
  !s.firstHalf && seconds > 0 && seconds < SECONDS && Math.abs(s.diff) <= ONE_SCORE;

/** The two models' chances, averaged in log odds. */
export function mix(ending: Ending, usual: number, s: Side, seconds: number, yards: number) {
  const share = weight(seconds);
  const [now, late] = [usual, ending.chance(s, seconds, yards)].map((p) =>
    logit(clamp(p, 0.001, 0.999)),
  ) as [number, number];
  return expit((1 - share) * now + share * late);
}

/** Whether an answer could depend on the ending, so it has to wait for the file. */
export const needsEnding = (s: { quarter: number; secondsLeft: number }) =>
  s.quarter === 4 && s.secondsLeft <= NEEDED_FROM;
