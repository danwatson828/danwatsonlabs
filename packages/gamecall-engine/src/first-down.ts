/**
 * The chance the team with the ball wins, at the start of a regulation first down. A port of
 * pipelines/nfl/wp/first_down.py: a smooth model averaged with 300 small trees, then the clock
 * rules. Almost all of the engine's time is spent here, so it values many clocks and spots for one
 * score at a time.
 */
import { at, clamp, expit, reader, type Pieces } from "./curve";
import type { Fit, Trees } from "./fit";

/** One moment from one team's side, without the clock or the spot. */
export interface Side {
  firstHalf: boolean;
  diff: number;
  favored: number;
  home: number;
  timeouts: number;
  opponentTimeouts: number;
  /** 1 if this team gets the second-half kickoff. Always 0 after halftime. */
  secondHalfBall: number;
}

export const flip = (s: Side): Side => ({
  firstHalf: s.firstHalf,
  diff: -s.diff,
  favored: -s.favored,
  home: 1 - s.home,
  timeouts: s.opponentTimeouts,
  opponentTimeouts: s.timeouts,
  secondHalfBall: s.firstHalf ? 1 - s.secondHalfBall : 0,
});

const LEAD = [-60, -30, -18, -10, -5, 0, 5, 10, 18, 30, 60];
const SPREAD = [-15, -7, -3, 0, 3, 7, 15];
const FIELD = [-99, -85, -70, -50, -35, -15, -1];
const KEY_LEADS = [-16, -11, -8, -7, -3, -2, 0, 1, 2, 4, 7, 9, 12, 17];
const SURE_LOGIT = Math.log((1 - 1e-6) / 1e-6);

// Running out the clock: three runs and a punt.
const PLAY_CLOCK = 40;
const TWO_MINUTE_WARNING = 120;
const KNEEL_ROOM = 96;
const SNAP = 5;
const PUNT = 9;
const PUNT_NET = 40;
const PUNT_TOUCHBACK = 80;
const RUN_OUT_FROM = 180;
const SURE = 0.99;

function secondsHandedBack(seconds: number, timeouts: number): number {
  let left = seconds;
  let saved = timeouts;
  for (let i = 0; i < 3; i++) {
    const before = left;
    left -= SNAP;
    const warning = before > TWO_MINUTE_WARNING && left <= TWO_MINUTE_WARNING;
    const stopped = !warning && saved > 0;
    if (stopped) saved--;
    if (!warning && !stopped)
      left =
        left > TWO_MINUTE_WARNING
          ? Math.max(left - PLAY_CLOCK, TWO_MINUTE_WARNING)
          : left - PLAY_CLOCK;
  }
  return Math.max(left - PUNT, 0);
}

// What each part of the smooth model is multiplied by, all of it depending on the clock.
type FieldCurves = { one: Pieces; late: Pieces; last: Pieces; halfLate: Pieces; now: Pieces };
const REACH = [-8, -3, -2, 1, 4];

function smoothModel(weights: readonly number[]) {
  const r = reader(weights);
  const lead = [r.curve(LEAD), r.curve(LEAD)] as const;
  const spread = [r.curve(SPREAD), r.curve(SPREAD)] as const;
  const [one, late, last, halfLate] = [
    r.curve(FIELD),
    r.curve(FIELD),
    r.curve(FIELD),
    r.curve(FIELD),
  ];
  const inReachLast = new Map([-8, -3, -2].map((k) => [k, r.curve(FIELD)]));
  const leads = { late: r.steps(KEY_LEADS.length), last: r.steps(KEY_LEADS.length) };
  const mine = { late: r.line(), last: r.line() };
  const theirs = { late: r.line(), last: r.line() };
  const leadsNow = { now: r.steps(KEY_LEADS.length), early: r.steps(KEY_LEADS.length) };
  for (const k of [1, 4]) inReachLast.set(k, r.curve(FIELD));
  const reach = REACH.map((k) => ({ k, now: r.curve(FIELD), late: r.curve(FIELD) }));
  const free = Array.from({ length: 6 }, r.line);
  const home = [r.line(), r.line()] as const;
  const ball = [r.line(), r.line()] as const;
  const flat = { now: r.line(), early: r.line() };
  if (!r.done()) throw new Error("the first-down weights don't fit the model");

  // Field position counts for more once a score would tie or win. One set of curves per band.
  const add = (into: Pieces, from: Pieces) => from.forEach((v, i) => (into[i]! += v));
  const bands: FieldCurves[] = [];
  for (let passed = 0; passed <= REACH.length; passed++) {
    const curves = {
      one,
      halfLate,
      late: late!.slice(),
      last: last!.slice(),
      now: new Float64Array(one!.length),
    } as FieldCurves;
    for (const { k, now, late: l } of reach.slice(0, passed)) {
      add(curves.now, now);
      add(curves.late, l);
      add(curves.last, inReachLast.get(k)!);
    }
    bands.push(curves);
  }

  /** The model for one score and set of teams, as a function of the clock and the spot. */
  return (s: Side) => {
    const field = bands[REACH.filter((k) => s.diff >= k).length]!;
    const key = KEY_LEADS.filter((k) => s.diff >= k).length;
    const kept = 3 - s.opponentTimeouts;
    const pull = [at(SPREAD, spread[0], s.favored), at(SPREAD, spread[1], s.favored)] as const;
    const c = {
      one: free[0]! + home[0] * s.home + (ball[0] - 0.5 * ball[1]) * s.secondHalfBall,
      left: free[1]! + home[1] * s.home + ball[1] * s.secondHalfBall,
      late: free[3]! + leads.late[key]! + mine.late * s.timeouts + theirs.late * kept,
      last: free[4]! + leads.last[key]! + mine.last * s.timeouts + theirs.last * kept,
      now: flat.now + leadsNow.now[key]!,
      early: flat.early + leadsNow.early[key]!,
    };
    return (left: number, halfSeconds: number, yards: number) => {
      const seconds = left * 3600;
      const swing = Math.sqrt(left + 0.01);
      const late = Math.exp(-seconds / 600);
      const last = Math.exp(-seconds / 120);
      const now = Math.exp(-seconds / 40);
      const halfLate = s.firstHalf ? Math.exp(-halfSeconds / 120) : 0;
      const x = -clamp(yards, 1, 99);
      let k = 0;
      while (k < 5 && x >= FIELD[k + 1]!) k++;
      const u = (x - FIELD[k]!) / (FIELD[k + 1]! - FIELD[k]!);
      const i = 4 * k;
      let spot = 0;
      for (let j = 3; j >= 0; j--)
        spot =
          spot * u +
          field.one[i + j]! +
          late * field.late[i + j]! +
          last * field.last[i + j]! +
          halfLate * field.halfLate[i + j]! +
          now * field.now[i + j]!;
      const d = s.diff / swing;
      return (
        spot +
        at(LEAD, lead[0], d) +
        (1 - left) * at(LEAD, lead[1], d) +
        ((pull[0] + pull[1] * left) * left) / swing +
        c.one +
        c.left * left +
        free[2]! / swing +
        c.late * late +
        c.last * last +
        free[5]! * halfLate +
        c.now * now +
        c.early * Math.exp(-seconds / 1500)
      );
    };
  };
}

function addTrees(t: Trees, from: number, to: number, x: Float32Array): number {
  const { feature, cut, leaf } = t;
  let total = 0;
  for (let n = from; n < to; n++) {
    const o = n * 15;
    let i = x[feature[o]!]! >= cut[o]! ? 2 : 1;
    i = 2 * i + (x[feature[o + i]!]! >= cut[o + i]! ? 2 : 1);
    i = 2 * i + (x[feature[o + i]!]! >= cut[o + i]! ? 2 : 1);
    i = 2 * i + (x[feature[o + i]!]! >= cut[o + i]! ? 2 : 1);
    total += leaf[o + n + i - 15]!;
  }
  return total;
}

export type Clocks = ArrayLike<number>;

export function firstDownModel(fit: Fit["first_down"]) {
  const smooth = smoothModel(fit.additive);
  const [b0, b1, b2, b3, b4] = fit.baseline as [number, number, number, number, number];
  const [perPoint, perSpread, fade, floor] = [b1, b2, b3, b4].map(Math.exp) as [
    number,
    number,
    number,
    number,
  ];
  const { trees, early } = fit;
  const x = new Float32Array(10);

  /** Without the clock rules. */
  function predict(s: Side, halfSeconds: Clocks, yards: Clocks, out: Float64Array) {
    const curve = smooth(s);
    x[1] = s.diff;
    x[4] = s.timeouts;
    x[5] = s.opponentTimeouts;
    x[8] = s.home;
    x[9] = s.secondHalfBall;
    for (let i = 0; i < out.length; i++) {
      const seconds = halfSeconds[i]! + (s.firstHalf ? 1800 : 0);
      const left = seconds / 3600;
      const base =
        (b0 + perPoint * s.diff + perSpread * s.favored * left ** fade) / Math.sqrt(left + floor);
      x[0] = base;
      x[2] = s.favored * Math.exp(-4 * (1 - left));
      x[3] = yards[i]!;
      x[6] = seconds;
      x[7] = halfSeconds[i]!;
      const late = clamp((900 - seconds) / 690, 0, 1);
      let tree = base + addTrees(trees, 0, early, x);
      if (late > 0) tree += late * addTrees(trees, early, trees.count, x);
      const both =
        clamp(curve(left, halfSeconds[i]!, yards[i]!), -SURE_LOGIT, SURE_LOGIT) +
        clamp(tree, -SURE_LOGIT, SURE_LOGIT);
      out[i] = expit(both / 2);
    }
  }

  return function value(s: Side, halfSeconds: Clocks, yards: Clocks, out: Float64Array) {
    predict(s, halfSeconds, yards, out);
    if (s.firstHalf || s.diff <= 0) return;
    // A leader has at least what three runs and a punt would leave it with, and kneeling can win.
    const rows: number[] = [];
    for (let i = 0; i < out.length; i++)
      if (halfSeconds[i]! <= RUN_OUT_FROM && yards[i]! <= KNEEL_ROOM) rows.push(i);
    if (!rows.length) return;
    const best = new Float64Array(rows.length);
    const spots = rows.map((i) => Math.min(100 - yards[i]! + PUNT_NET, PUNT_TOUCHBACK));
    const other = flip(s);
    for (let spent = 0; spent <= s.opponentTimeouts; spent++) {
      const left = rows.map((i) => secondsHandedBack(halfSeconds[i]!, spent));
      const able = left.flatMap((v, j) => (v > 0 ? [j] : []));
      if (!able.length) continue;
      const chance = new Float64Array(able.length);
      predict(
        { ...other, timeouts: s.opponentTimeouts - spent },
        able.map((j) => left[j]!),
        able.map((j) => spots[j]!),
        chance,
      );
      able.forEach((j, n) => (best[j] = Math.max(best[j]!, chance[n]!)));
    }
    const kneel = Math.min((3 - s.opponentTimeouts) * PLAY_CLOCK + 3, TWO_MINUTE_WARNING);
    rows.forEach((i, j) => {
      out[i] = halfSeconds[i]! <= kneel ? 1 : Math.max(out[i]!, Math.min(1 - best[j]!, SURE));
    });
  };
}
