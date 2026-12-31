/**
 * One fitted version of the engine, as packed by pipelines/nfl/export_web.py. A file holds one
 * (the shipped fit) or fifty (the resampled refits behind the ranges).
 */

import type { Ending } from "./ending";

export interface Kicks {
  result: number[]; // 0 received, 1 recovered, 2 returned for a touchdown, 3 kicking team's
  start: number[];
  seconds: number[];
  chance: number[];
}

export interface Trees {
  count: number;
  feature: Uint8Array; // 15 splits a tree, breadth first
  cut: Float32Array;
  leaf: Float64Array; // 16 leaves a tree
}

/** Runs (0) and passes (1) on first to third down. Built by pipelines/nfl/early.py. */
export interface Early {
  /** By call, down, distance and zone: shares of 10,000 for lost, touchdown, incomplete, flag,
   * then each size of gain. */
  chance: number[][][][][];
  gain: number[];
  flag: number;
  lost: number[];
  returned: number[];
  seconds: number[][];
  passes: number[][][];
}

/** How long a play takes when it stops the clock: seconds and how often. */
export type Lengths = [seconds: number, share: number][];

export interface Fit {
  early: Early;
  first_down: { additive: number[]; baseline: number[]; early: number; trees: Trees };
  kickoffs: { normal: Kicks; onside: Kicks; free_kick: Kicks; onside_rate: number[][] };
  drives: {
    coef: number[][];
    intercept: number[];
    last_season: number;
    lengths: number[][][];
    next_spots: number[][];
  };
  /** The chance of winning a game level after four quarters, by how much a team was favored by.
   * Only packed for past seasons, whose overtime rules this port doesn't play out. */
  overtime_start?: { favored: number[]; chance: number[] };
  extra_point: number;
  two_point: number;
  go: {
    convert: number[];
    gain: number[];
    fail_net: number[][];
    fail_chance: number[][];
    returned: number;
    clock: number[][][];
    stop: { touchdown: number; failure: number; penalty: number };
    lengths: { touchdown: Lengths; failure: Lengths };
    goal_penalty: [number, number];
  };
  field_goal: {
    make: number[];
    last_season: number;
    penalty: number;
    penalty_yards: number;
    returned: number;
    seconds: number;
    spread: Lengths;
  };
  punt: {
    spots: number[][];
    chance: number[][];
    touchback: number[];
    rare: number[][];
    blocked_net: number;
    penalty_yards: number;
    seconds: number;
    spread: Lengths;
  };
  trained_through: number;
  /** The last two minutes, from a file of its own (ending.ts). Without it, late answers come from
   * the usual model alone, as they do for past games and coach grades. */
  ending?: Ending;
}

const SPLITS = 15;
const LEAVES = 16;

type PackedTrees = { trees: number; cuts: number; step: number; bytes: number };

/** Unpacks an already gunzipped file. */
export function readFits(buffer: ArrayBuffer): Fit[] {
  const size = new DataView(buffer).getUint32(0, true);
  const fits = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Fit[];
  let at = 4 + size;
  for (const fit of fits) {
    const packed = fit.first_down.trees as unknown as PackedTrees;
    const n = packed.trees * SPLITS;
    const cuts = new Float32Array(buffer, at, packed.cuts);
    const place = new Uint16Array(buffer, at + 4 * packed.cuts, n);
    const steps = new Int16Array(buffer, at + 4 * packed.cuts + 2 * n, packed.trees * LEAVES);
    const feature = at + 4 * packed.cuts + 2 * n + 2 * steps.length;
    fit.first_down.trees = {
      count: packed.trees,
      feature: new Uint8Array(buffer, feature, n),
      cut: Float32Array.from(place, (i) => cuts[i]!),
      leaf: Float64Array.from(steps, (v) => v * packed.step),
    };
    at += packed.bytes;
  }
  return fits;
}

/** Some servers unzip on the way, so a file that already is comes back as it was. */
export async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(data, 0, 2);
  if (a !== 0x1f || b !== 0x8b) return data;
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}
