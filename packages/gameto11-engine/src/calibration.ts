/**
 * Calibration helpers (model spec, section 6, targets C2 to C5). Each one reads the model's own
 * chances for one player on offense against one defender, so the numbers are exact expected
 * values, with no sampling noise. Results: docs/evals/gameto11-v0.md.
 */
import { RULES } from "./params";
import { LEVELS, moveWeights, pBlock, pMake, pTurnover, separation } from "./probabilities";
import type { Body, ChosenMove, Profile, ShotMix } from "./types";
import { makeProfile } from "./fixtures";

export interface Offense {
  /** Expected points per shot attempt, putbacks aside (1s and 2s). */
  pointsPerShot: number;
  /** Share of shots by shot-mix kind: what the player chooses against this defender. */
  shares: ShotMix;
  /** Chance a rim attempt (drive or post) is blocked. */
  blocksPerRim: number;
  /** Chance a possession ends in a turnover before a move. */
  turnover: number;
}

const KIND: Record<ChosenMove, keyof ShotMix> = {
  drive: "rim",
  post: "post",
  floater: "floater",
  pullup: "mid",
  fadeaway: "mid",
  three: "three",
};

/** `value` scores an inside and an outside make: the game's 1s and 2s unless given. */
export function offense(
  o: Profile,
  d: Profile,
  value: [inside: number, outside: number] = [RULES.inside, RULES.outside],
): Offense {
  const w = moveWeights(o, d);
  const shares: ShotMix = { rim: 0, post: 0, floater: 0, mid: 0, three: 0 };
  let points = 0;
  let rimBlocks = 0;
  let rimShare = 0;
  for (const m of Object.keys(w) as ChosenMove[]) {
    shares[KIND[m]] += w[m];
    const sep = separation(o, d, m);
    const pts = m === "three" ? value[1] : value[0];
    let blocked = 0;
    for (const l of LEVELS) {
      const pb = pBlock(o, d, m, l);
      blocked += sep[l] * pb;
      points += w[m] * sep[l] * (1 - pb) * pMake(o, d, m, l, false) * pts;
    }
    if (m === "drive" || m === "post") {
      rimBlocks += w[m] * blocked;
      rimShare += w[m];
    }
  }
  return {
    pointsPerShot: points,
    shares,
    blocksPerRim: rimShare > 0 ? rimBlocks / rimShare : 0,
    turnover: pTurnover(o, d),
  };
}

/** An average defender: era-average skills (every rating 0) on the given body. */
export const averageDefender = (body: Body): Profile =>
  makeProfile({
    slug: "average-defender",
    name: "Average defender (fictional)",
    body,
    opponent: body,
  });

/** Spearman rank correlation, ties given their average rank. */
export function spearman(xs: readonly number[], ys: readonly number[]): number {
  const rank = (v: readonly number[]) => {
    const order = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]);
    const r = new Array<number>(v.length);
    for (let i = 0; i < order.length;) {
      let j = i;
      while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
      for (let k = i; k <= j; k++) r[order[k]![1]] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  };
  const rx = rank(xs);
  const ry = rank(ys);
  const n = xs.length;
  const mean = (n - 1) / 2;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    num += (rx[i]! - mean) * (ry[i]! - mean);
    dx += (rx[i]! - mean) ** 2;
    dy += (ry[i]! - mean) ** 2;
  }
  return num / Math.sqrt(dx * dy);
}
