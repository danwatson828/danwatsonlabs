/**
 * What going for it, kicking and punting each lead to, and what each is worth. A port of
 * pipelines/nfl/fourth for regulation under the current regular season's rules.
 */
import { at, below, clamp, expit, reader, sum } from "./curve";
import { flip, type Side } from "./first-down";
import type { Fit } from "./fit";
import { SEASON, winModel } from "./win";

export type Roof = "outdoors" | "dome" | "closed" | "open";
export type Action = "go" | "field_goal" | "punt";
export const ACTIONS: readonly Action[] = ["go", "field_goal", "punt"];

/** A fourth down, from the side of the team with the ball. */
export interface Fourth {
  quarter: 1 | 2 | 3 | 4;
  /** Left in the half, not the quarter. */
  secondsLeft: number;
  scoreDiff: number;
  favoredBy: number;
  /** Points expected in the game, both teams together. */
  total: number;
  yardsToGoal: number;
  yardsToGo: number;
  roof: Roof;
  /** 1 at home, 0 away, 0.5 at a neutral site. */
  home: number;
  timeouts: number;
  opponentTimeouts: number;
  receivesSecondHalf: boolean | null;
}

/** By action: chance of winning, or null where the kick isn't offered. */
export type Values = Record<Action, number | null>;
export interface Answer {
  values: Values;
  /** The chance of a conversion or a made kick. A punt has no such number. */
  success: Values;
}

export const KICK_YARDS = 18;
export const LONGEST_KICK = 70;

export type Result =
  "first_down" | "turnover" | "touchdown" | "return_touchdown" | "field_goal" | "safety";
interface Outcome {
  result: Result;
  chance: number;
  seconds: number;
  spot?: number;
  timeouts?: number;
  opponentTimeouts?: number;
}

// --- Going for it --------------------------------------------------------------------------------

const DISTANCE = [30, 20, 14, 10, 7, 5, 3, 2, 1].map((d) => -Math.log(d));
const ROOM = [0, 3, 8, 15, 30];
const SCORE = [-28, -14, -7, 0, 7, 14, 28];
const PAST = [0, 1, 2, 4, 7, 12, 20, 35, 60];
const LEFT = [1, 2, 3, 5, 10, 20, 30];
const DISTANCES = [1, 2, 4, 6, 10, 15];
const TYPICAL = [1, 2, 3.4, 5.5, 8.5, 12.5, 19].map(Math.log);
const GAIN_BINS = [0, 1, 2, 3, 5, 8, 13, 21, 36, 98];

function convertModel(weights: readonly number[]) {
  const r = reader(weights);
  const [every, , usual, desperateCurve] = [
    r.curve(DISTANCE),
    r.curve(DISTANCE), // third downs
    r.curve(DISTANCE),
    r.curve(DISTANCE),
  ];
  const [nearEnding, nearNot] = [r.line(), r.line()];
  const room = r.curve(ROOM);
  const anyRoom = r.line() + r.line();
  const [spread, total] = [r.line(), r.line()];
  const [one, fourth, desperate, desperateFourth, ending, endingFourth] = Array.from(
    { length: 6 },
    r.line,
  ) as [number, number, number, number, number, number];
  const score = r.curve(SCORE);
  if (!r.done()) throw new Error("the conversion weights don't fit the model");

  return (s: Fourth) => {
    const near = -Math.log(s.yardsToGo);
    const beyond = s.yardsToGoal - s.yardsToGo;
    const end = Math.exp(-s.secondsLeft / 60);
    const { scoreDiff: d, secondsLeft: t } = s;
    const mustScore = s.quarter === 4 && ((d < 0 && t <= 120) || (d <= -9 && t <= 600) || d <= -17);
    return expit(
      at(DISTANCE, every!, near) +
        at(DISTANCE, mustScore ? desperateCurve! : usual!, near) +
        near * (end * nearEnding + (1 - end) * nearNot) +
        at(ROOM, room, beyond) +
        (beyond >= 1 ? anyRoom : 0) +
        (spread * s.favoredBy) / 10 +
        (total * s.total) / 10 +
        one +
        fourth +
        (mustScore ? desperate + desperateFourth : 0) +
        end * (ending + endingFourth) +
        at(SCORE, score, d),
    );
  };
}

/** The chance a conversion goes at least 0, 1, 2 … `room` yards past the line. */
function gainModel(weights: readonly number[]) {
  const r = reader(weights);
  const past = [r.curve(PAST), r.curve(PAST), r.curve(PAST), r.curve(PAST)] as const;
  const left = [r.curve(LEFT), r.curve(LEFT), r.curve(LEFT)] as const;
  const w = Array.from({ length: 10 }, r.line);
  if (!r.done()) throw new Error("the gain weights don't fit the model");

  return (yardsToGo: number, room: number) => {
    const distance = TYPICAL[below(DISTANCES, yardsToGo)]!;
    const short = distance === 0 ? 1 : 0;
    const alive = [1];
    for (let yard = 0; yard < room; yard++) {
      const p = Math.min(yard, 60);
      const l = clamp(room - yard, 1, 30);
      const start = Math.exp(-p / 3);
      const stop = expit(
        at(PAST, past[0], p) +
          distance * at(PAST, past[1], p) +
          short * at(PAST, past[2], p) +
          at(PAST, past[3], p) +
          at(LEFT, left[0], l) +
          start * at(LEFT, left[1], l) +
          short * at(LEFT, left[2], l) +
          w[0]! +
          w[1]! * distance +
          w[2]! * start +
          w[3]! * start * distance +
          w[4]! * short +
          w[5]! * short * start +
          w[6]! +
          w[7]! * start +
          w[8]! * short +
          w[9]! * short * start,
      );
      alive.push(alive[yard]! * (1 - stop));
    }
    return alive;
  };
}

/** How much hurry the team with the ball is in, as a place in the fitted clock table. */
function pace(s: Fourth): number {
  const { quarter, scoreDiff: d, secondsLeft: t } = s;
  const fourth = quarter === 4;
  if (fourth && d > 0 && t <= 120) return 7;
  if ((quarter === 2 || fourth) && t <= 120)
    return 3 + (t <= 40 ? 2 : 0) + (s.timeouts === 0 ? 1 : 0);
  if (fourth && d > 0 && t <= 300) return 2;
  if (fourth && d < 0 && t <= 600) return 1;
  return 0;
}

function goModel(fit: Fit["go"]) {
  const converts = convertModel(fit.convert);
  const gain = gainModel(fit.gain);
  const { stop } = fit;

  function outcomes(s: Fourth): Outcome[] {
    const p = converts(s);
    const out: Outcome[] = [];
    const room = s.yardsToGoal - s.yardsToGo;
    if (room <= 0) {
      const penalty = p * fit.goal_penalty[0];
      const spot = Math.max(1, fit.goal_penalty[1] * s.yardsToGoal);
      out.push({ result: "touchdown", chance: p - penalty, seconds: stop.touchdown });
      out.push({ result: "first_down", chance: penalty, spot, seconds: stop.penalty });
    } else {
      const reach = gain(s.yardsToGo, room);
      out.push({ result: "touchdown", chance: p * reach[room]!, seconds: stop.touchdown });
      const ways = fit.clock[pace(s)]!.filter(
        (w) => w[1]! <= s.timeouts && w[2]! <= s.opponentTimeouts,
      );
      const open = sum(ways.map((w) => w[3]!));
      for (let b = 0; b < GAIN_BINS.length - 1; b++) {
        let chance = 0;
        let yards = 0;
        for (let y = GAIN_BINS[b]!; y < Math.min(GAIN_BINS[b + 1]!, room); y++) {
          const here = p * (reach[y]! - reach[y + 1]!);
          chance += here;
          yards += here * y;
        }
        if (chance <= 0) continue;
        for (const [seconds, mine, theirs, share] of ways as [number, number, number, number][])
          out.push({
            result: "first_down",
            chance: (chance * share) / open,
            spot: room - yards / chance,
            seconds,
            timeouts: mine,
            opponentTimeouts: theirs,
          });
      }
    }
    const back = (1 - p) * fit.returned;
    out.push({ result: "return_touchdown", chance: back, seconds: stop.failure });
    const i = clamp(Math.round(s.yardsToGo), 1, fit.fail_net.length) - 1;
    const shares = fit.fail_chance[i]!;
    const all = sum(shares);
    fit.fail_net[i]!.forEach((net, k) => {
      const chance = ((1 - p - back) * shares[k]!) / all;
      const spot = 100 - (s.yardsToGoal - net);
      if (spot <= 0) out.push({ result: "safety", chance, seconds: stop.failure });
      else
        out.push({
          result: "turnover",
          chance,
          spot: spot >= 100 ? 80 : Math.max(spot, 1),
          seconds: stop.failure,
        });
    });
    return out;
  }
  return { success: converts, outcomes };
}

// --- Field goals ---------------------------------------------------------------------------------

const KICK = [-38, -34, -28, -22, -16, -10, -1];

function fieldGoalModel(fit: Fit["field_goal"]) {
  const r = reader(fit.make);
  const curve = r.curve(KICK);
  const [slope, far, farther, one, era, indoors, open] = Array.from({ length: 7 }, r.line) as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (!r.done()) throw new Error("the field goal weights don't fit the model");
  const year = (Math.min(SEASON, fit.last_season) - 2010) / 10;

  function success(s: Fourth): number | null {
    const line = s.yardsToGoal;
    if (line + KICK_YARDS > LONGEST_KICK) return null;
    const past = Math.max(line - 32, 0) / 10;
    const roof = s.roof === "open" ? open : s.roof === "outdoors" ? 0 : indoors;
    return expit(
      at(KICK, curve, -line) -
        (slope * line) / 10 -
        far * past -
        farther * past * past +
        one +
        era * year +
        roof,
    );
  }

  function outcomes(s: Fourth): Outcome[] {
    const good = success(s);
    if (good === null) return [];
    const { seconds, penalty } = fit;
    const missed = (1 - penalty) * (1 - good);
    const back = missed * fit.returned;
    return [
      { result: "field_goal", chance: (1 - penalty) * good, seconds },
      {
        result: "turnover",
        chance: missed - back,
        spot: 100 - Math.max(s.yardsToGoal + 8, 20),
        seconds,
      },
      { result: "return_touchdown", chance: back, seconds: 2 * seconds },
      {
        result: "first_down",
        chance: penalty,
        spot: Math.max(s.yardsToGoal - fit.penalty_yards, 1),
        seconds,
      },
    ];
  }
  return { success, outcomes };
}

// --- Punts ---------------------------------------------------------------------------------------

/** Nobody punts from closer, so closer lines use results from here. */
const CLOSEST_PUNT = 33;

function puntOutcomes(fit: Fit["punt"], s: Fourth): Outcome[] {
  const line = s.yardsToGoal;
  const at = clamp(line, CLOSEST_PUNT, 99) - CLOSEST_PUNT;
  const { seconds } = fit;
  const [blocked, returned, muffed, touchdown, safety, penalty] = fit.rare[at] as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const away = 1 - sum(fit.rare[at]!);
  const back = away * fit.touchback[at]!;
  const spots = fit.spots[at]!;
  const total = sum(fit.chance[at]!);
  const shares = fit.chance[at]!.map((c) => c / total);
  const landed = 100 - sum(spots.map((x, i) => x * shares[i]!));
  const block = clamp(100 - line + fit.blocked_net, 1, 99);
  return [
    { result: "turnover", chance: back, spot: 80, seconds },
    { result: "turnover", chance: blocked, spot: block, seconds },
    { result: "return_touchdown", chance: returned, seconds },
    { result: "first_down", chance: muffed, spot: landed, seconds },
    { result: "touchdown", chance: touchdown, seconds },
    { result: "safety", chance: safety, seconds },
    {
      result: "first_down",
      chance: penalty,
      spot: Math.max(line - fit.penalty_yards, 1),
      seconds,
    },
    ...spots.map((spot, i): Outcome => ({
      result: "turnover",
      chance: (away - back) * shares[i]!,
      spot,
      seconds,
    })),
  ];
}

// --- All together --------------------------------------------------------------------------------

/** One fit, ready to value fourth downs. */
export function engine(fit: Fit) {
  const go = goModel(fit.go);
  const fieldGoal = fieldGoalModel(fit.field_goal);

  return function answer(s: Fourth): Answer {
    const win = winModel(fit);
    const firstHalf = s.quarter <= 2;
    const mine: Side = {
      firstHalf,
      diff: s.scoreDiff,
      favored: s.favoredBy,
      home: s.home,
      timeouts: s.timeouts,
      opponentTimeouts: s.opponentTimeouts,
      secondHalfBall: firstHalf && s.receivesSecondHalf ? 1 : 0,
    };
    const theirs = flip(mine);

    function worth(outcomes: Outcome[]): number {
      let total = 0;
      // First downs that share a side and timeouts are valued together, which is much faster.
      const groups = new Map<string, { side: Side; ours: boolean; rows: Outcome[] }>();
      for (const o of outcomes) {
        if (o.chance <= 0) continue;
        const left = Math.max(s.secondsLeft - o.seconds, 0);
        if (o.result === "first_down" || o.result === "turnover") {
          const ours = o.result === "first_down";
          const [a, b] = [o.timeouts ?? 0, o.opponentTimeouts ?? 0];
          const key = `${ours}${a}${b}`;
          let group = groups.get(key);
          if (!group) {
            const side = {
              ...mine,
              timeouts: Math.max(mine.timeouts - a, 0),
              opponentTimeouts: Math.max(mine.opponentTimeouts - b, 0),
            };
            groups.set(key, (group = { side: ours ? side : flip(side), ours, rows: [] }));
          }
          group.rows.push(o);
        } else if (o.result === "touchdown")
          total += o.chance * win.touchdown({ ...mine, diff: mine.diff + 6 }, left);
        else if (o.result === "return_touchdown")
          total += o.chance * (1 - win.touchdown({ ...theirs, diff: theirs.diff + 6 }, left));
        else if (o.result === "field_goal")
          total += o.chance * (1 - win.kickoff({ ...theirs, diff: theirs.diff - 3 }, left));
        else
          total += o.chance * (1 - win.kickoff({ ...theirs, diff: theirs.diff + 2 }, left, true));
      }
      for (const { side, ours, rows } of groups.values()) {
        const p = win.firstDownsAt(
          side,
          rows.map((o) => Math.max(s.secondsLeft - o.seconds, 0)),
          rows.map((o) => clamp(o.spot!, 1, 99)),
        );
        rows.forEach((o, i) => (total += o.chance * (ours ? p[i]! : 1 - p[i]!)));
      }
      return total;
    }

    const kick = fieldGoal.success(s);
    return {
      values: {
        go: worth(go.outcomes(s)),
        field_goal: kick === null ? null : worth(fieldGoal.outcomes(s)),
        punt: worth(puntOutcomes(fit.punt, s)),
      },
      success: { go: go.success(s), field_goal: kick, punt: null },
    };
  };
}

// --- What happens next ---------------------------------------------------------------------------

/** One option's possible endings: how likely each is, and where the ball could be. */
export interface Next {
  results: { result: Result; chance: number }[];
  /** By yard line, counted in yards from the goal the deciding team is attacking. */
  spots: { yardsToGoal: number; ours: boolean; chance: number }[];
}

/** Every option's endings under one fit. Null for a kick that isn't offered. */
export function endings(fit: Fit) {
  const go = goModel(fit.go);
  const fieldGoal = fieldGoalModel(fit.field_goal);

  function next(outcomes: Outcome[]): Next | null {
    if (!outcomes.length) return null;
    const results = new Map<Result, number>();
    const spots = new Map<string, Next["spots"][number]>();
    for (const { result, chance, spot } of outcomes) {
      if (chance <= 0) continue;
      results.set(result, (results.get(result) ?? 0) + chance);
      if (spot === undefined) continue;
      const ours = result === "first_down";
      const yardsToGoal = clamp(Math.round(ours ? spot : 100 - spot), 1, 99);
      const at = `${ours}${yardsToGoal}`;
      const seen = spots.get(at);
      if (seen) seen.chance += chance;
      else spots.set(at, { yardsToGoal, ours, chance });
    }
    return {
      results: [...results].map(([result, chance]) => ({ result, chance })),
      spots: [...spots.values()],
    };
  }
  return (s: Fourth): Record<Action, Next | null> => ({
    go: next(go.outcomes(s)),
    field_goal: next(fieldGoal.outcomes(s)),
    punt: next(puntOutcomes(fit.punt, s)),
  });
}
