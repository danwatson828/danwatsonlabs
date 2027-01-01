/**
 * What going for it, kicking and punting each lead to, and what each is worth. A port of
 * pipelines/nfl/fourth under the current regular season's rules.
 */
import { at, below, clamp, expit, reader, sum } from "./curve";
import { earlyDowns, endingsOf, passShare, type Call, type Down, type LastDown } from "./early";
import { flip, type Side } from "./first-down";
import type { Fit, Lengths } from "./fit";
import { DEFICITS, overtime } from "./overtime";
import { SEASON, winModel, type WinModel } from "./win";

export type Roof = "outdoors" | "dome" | "closed" | "open";
/** What's about to happen: a down, the try after a touchdown, or a kickoff. */
export type Moment = 1 | 2 | 3 | 4 | "try" | "kickoff";
export type Action =
  "run" | "pass" | "go" | "field_goal" | "punt" | "kick_one" | "go_two" | "deep" | "onside";
export const ACTIONS: readonly Action[] = [
  "run",
  "pass",
  "go",
  "field_goal",
  "punt",
  "kick_one",
  "go_two",
  "deep",
  "onside",
];
/** Before fourth down, a kick is only worth showing when the half is about to end. */
const RUSHED = 60;
const EARLY: Action[] = ["run", "pass", "field_goal"];
/** The choices at each moment, in the order they're shown. */
export const choices = (m: Moment): Action[] =>
  m === "try"
    ? ["kick_one", "go_two"]
    : m === "kickoff"
      ? ["deep", "onside"]
      : m === 4
        ? ["go", "field_goal", "punt"]
        : EARLY;

/** A decision, from the side of the team making it. On a kickoff that's the team kicking. */
export interface Fourth {
  /** Fourth down unless it says otherwise. */
  moment?: Moment;
  /** 5 is overtime, which only fourth downs and tries can be in. */
  quarter: 1 | 2 | 3 | 4 | 5;
  /**
   * Overtime only: 1 for the first possession, 2 for the drive that has to answer a score, 3 once
   * both teams have had a chance and the next score wins.
   */
  possession?: 1 | 2 | 3;
  /** Left in the half, not the quarter. In overtime, left in the period. */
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

/** By action: chance of winning. Null where the kick is too long, missing if it isn't a choice. */
export type Values = Partial<Record<Action, number | null>>;
export interface Answer {
  values: Values;
  /** The chance of a conversion or a made kick. A punt has no such number. */
  success: Values;
  /** How often teams make this call here, where that's known. */
  usual?: Values;
}

export const KICK_YARDS = 18;
export const LONGEST_KICK = 70;

export type Result =
  | "next_down"
  | "first_down"
  | "turnover"
  | "touchdown"
  | "return_touchdown"
  | "field_goal"
  | "safety";
interface Outcome {
  result: Result;
  chance: number;
  seconds: number;
  spot?: number;
  timeouts?: number;
  opponentTimeouts?: number;
  /** The other team had the ball for a moment, which counts as its possession in overtime. */
  regained?: boolean;
}

/**
 * Near the end of a half one second can settle a game, so there a play that stops the clock takes
 * every length real ones have taken, by how often. Earlier the usual length is enough. With less
 * left than the longest play, teams pick one to fit the clock, so those keep the usual length too.
 */
const LENGTHS_FROM = 200;
const LENGTHS_TO = 15;
function overLengths(outcomes: Outcome[], lengths: (r: Result) => Lengths | null): Outcome[] {
  return outcomes.flatMap((o) => {
    const spread = lengths(o.result);
    if (!spread) return [o];
    return spread.map(([seconds, share]) => ({ ...o, seconds, chance: o.chance * share }));
  });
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
  const fourth = quarter >= 4; // teams hurry in overtime as they do late in the fourth quarter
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
    { result: "first_down", chance: muffed, spot: landed, seconds, regained: true },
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

/** The chance the kicking team gets an onside kick back. */
const recovered = (fit: Fit) => {
  const { result, chance } = fit.kickoffs.onside;
  return sum(chance.filter((_, i) => result[i] === 1 || result[i] === 3)) / sum(chance);
};

/** The fourth-down models, cut down to what the end of a series needs. */
function lastDown(
  fit: Fit,
  converts: (s: Fourth) => number,
  makes: (s: Fourth) => number | null,
  from: Fourth,
): LastDown {
  const as = (d: Down): Fourth => ({
    ...from,
    secondsLeft: d.seconds,
    yardsToGo: d.yardsToGo,
    yardsToGoal: d.yardsToGoal,
    timeouts: d.timeouts,
    opponentTimeouts: d.opponentTimeouts,
  });
  return {
    converts: (d) => converts(as(d)),
    makes: (d) => makes(as(d)),
    pace: (d) => pace(as(d)),
    puntsTo: (yardsToGoal) => {
      const kept = puntOutcomes(fit.punt, as({ ...from, down: 4, seconds: 0, yardsToGoal })).filter(
        (o) => o.result === "turnover",
      );
      return sum(kept.map((o) => o.chance * o.spot!)) / sum(kept.map((o) => o.chance));
    },
  };
}

export interface BreakEven {
  action: Action;
  versus: Action;
  /** The success rate the model expects. */
  model: number;
  needs: number;
}

/** One fit, ready to value decisions. */
export function engine(fit: Fit) {
  const go = goModel(fit.go);
  const fieldGoal = fieldGoalModel(fit.field_goal);

  /** The side of the team deciding, without the clock or the spot. */
  const sideOf = (s: Fourth): Side => ({
    firstHalf: s.quarter <= 2,
    diff: s.scoreDiff,
    favored: s.favoredBy,
    home: s.home,
    timeouts: s.timeouts,
    opponentTimeouts: s.opponentTimeouts,
    secondHalfBall: s.quarter <= 2 && s.receivesSecondHalf ? 1 : 0,
  });
  const downsFrom = (s: Fourth, win = winModel(fit)) =>
    earlyDowns(fit, win, sideOf(s), lastDown(fit, go.success, fieldGoal.success, s));

  /** What each result of a play is worth in overtime. */
  function inOvertime(s: Fourth) {
    const game = overtime(fit, s.favoredBy, SEASON);
    const number = s.possession!;
    /** Kicking off to the other team, for this one. `ahead` is by how much. */
    const kickOff = (ahead: number, left: number): number => {
      const goesOn = ahead === 0 || (number === 1 && DEFICITS.includes(ahead));
      if (!goesOn || left <= 0) return (Math.sign(ahead) + 1) / 2;
      return 1 - game.receiving(1, number + 1, ahead, left);
    };
    const tries = (diff: number, left: number) => {
      const [none, one, both] = [0, 1, 2].map((p) => kickOff(diff + p, left)) as [
        number,
        number,
        number,
      ];
      const { extra_point: made, two_point: two } = fit;
      return {
        none,
        both,
        kick_one: made * one + (1 - made) * none,
        go_two: two * both + (1 - two) * none,
      };
    };
    const worth = (o: Outcome): number => {
      const left = Math.max(s.secondsLeft - o.seconds, 0);
      const spot = clamp(o.spot ?? 50, 1, 99);
      const { scoreDiff: diff } = s;
      switch (o.result) {
        case "first_down":
          return game.possession(0, o.regained && !diff ? 3 : number, -diff, left, spot);
        case "turnover": // failing to answer a score ends it
          return diff < 0 ? 0 : 1 - game.possession(1, number + 1, 0, left, spot);
        case "field_goal":
          return kickOff(diff + 3, left);
        case "touchdown": {
          if (number === 3) return 1;
          const { kick_one, go_two } = tries(diff + 6, left);
          return Math.max(kick_one, go_two);
        }
        default: // any score by the defense wins
          return 0;
      }
    };
    return { tries, worth };
  }

  const triesFrom = (s: Fourth, win: WinModel) =>
    s.quarter === 5
      ? inOvertime(s).tries(s.scoreDiff, s.secondsLeft)
      : win.tries(sideOf(s), s.secondsLeft);

  /** The chance of winning, averaged over what a play can lead to. */
  function worthOf(s: Fourth, win: WinModel, outcomes: Outcome[]): number {
    if (s.quarter === 5) {
      const { worth } = inOvertime(s);
      return sum(outcomes.map((o) => (o.chance > 0 ? o.chance * worth(o) : 0)));
    }
    const mine = sideOf(s);
    const theirs = flip(mine);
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
      else total += o.chance * (1 - win.kickoff({ ...theirs, diff: theirs.diff + 2 }, left, true));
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

  /** Each option's results, late in a half with every length the play could take. */
  function results(action: "go" | "field_goal" | "punt", s: Fourth): Outcome[] {
    const all =
      action === "go"
        ? go.outcomes(s)
        : action === "punt"
          ? puntOutcomes(fit.punt, s)
          : fieldGoal.outcomes(s);
    if (s.quarter === 5 || s.secondsLeft > LENGTHS_FROM || s.secondsLeft <= LENGTHS_TO) return all;
    return overLengths(all, (result) => {
      if (action === "punt") return fit.punt.spread;
      if (action === "field_goal")
        return result === "return_touchdown" ? null : fit.field_goal.spread;
      if (result === "first_down") return null;
      return result === "touchdown" ? fit.go.lengths.touchdown : fit.go.lengths.failure;
    });
  }

  function answer(s: Fourth): Answer {
    const win = winModel(fit);
    const moment = s.moment ?? 4;
    const worth = (outcomes: Outcome[]) => worthOf(s, win, outcomes);

    if (moment === "try") {
      const { kick_one, go_two } = triesFrom(s, win);
      return {
        values: { kick_one, go_two },
        success: { kick_one: fit.extra_point, go_two: fit.two_point },
      };
    }
    if (moment === "kickoff")
      return {
        values: win.kicks(sideOf(s), s.secondsLeft),
        success: { deep: null, onside: recovered(fit) },
      };

    const kick = fieldGoal.success(s);
    if (moment !== 4) {
      const downs = downsFrom(s, win);
      const here = { ...s, down: moment, seconds: s.secondsLeft };
      const passes = passShare(fit.early, pace(s), moment, s.yardsToGo);
      const gets = (call: Call) =>
        sum(
          endingsOf(fit.early, call, here).map((e) =>
            e.result === "first_down" || e.result === "touchdown" ? e.chance : 0,
          ),
        );
      return {
        values: {
          run: downs.worth(here, 0),
          pass: downs.worth(here, 1),
          ...(kick !== null && s.secondsLeft <= RUSHED
            ? { field_goal: worth(results("field_goal", s)) }
            : {}),
        },
        success: { run: gets(0), pass: gets(1), field_goal: kick },
        usual: { run: 1 - passes, pass: passes },
      };
    }
    return {
      values: {
        go: worth(results("go", s)),
        field_goal: kick === null ? null : worth(results("field_goal", s)),
        punt: worth(results("punt", s)),
      },
      success: { go: go.success(s), field_goal: kick, punt: null },
    };
  }

  /**
   * How often going for it (or for two) has to work to match the best other option. Under 0 means
   * it's right even if it never works, over 1 that it never is.
   */
  function breakEven(s: Fourth): BreakEven | null {
    const win = winModel(fit);
    const { values, success } = answer(s);
    const moment = s.moment ?? 4;
    if (moment !== 4 && moment !== "try") return null;
    const action = moment === 4 ? "go" : "go_two";
    let works: number;
    let fails: number;
    if (moment === "try") {
      const { both, none } = triesFrom(s, win);
      [works, fails] = [both, none];
    } else {
      const all = results("go", s);
      const good = (o: Outcome) => o.result === "first_down" || o.result === "touchdown";
      [works, fails] = [all.filter(good), all.filter((o) => !good(o))].map(
        (some) => worthOf(s, win, some) / sum(some.map((o) => o.chance)),
      ) as [number, number];
    }
    const [versus, bar] = (Object.entries(values) as [Action, number | null][])
      .filter((x): x is [Action, number] => x[0] !== action && x[1] !== null)
      .sort((a, b) => b[1] - a[1])[0]!;
    if (works - fails < 1e-6) return null;
    return { action, versus, model: success[action]!, needs: (bar - fails) / (works - fails) };
  }

  /** The short version of fourth down that a series ends with, for checking it. */
  const shortFourth = (s: Fourth) => downsFrom(s).fourth({ ...s, down: 4, seconds: s.secondsLeft });
  return Object.assign(answer, { lastDown: shortFourth, breakEven });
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
      const ours = result === "first_down" || result === "next_down";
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
  /** Where the ball is after a try or a kickoff says little, so those have no endings. */
  return (s: Fourth): Partial<Record<Action, Next | null>> => {
    const moment = s.moment ?? 4;
    if (moment === "try" || moment === "kickoff") return {};
    const field_goal = next(fieldGoal.outcomes(s));
    if (moment === 4)
      return { go: next(go.outcomes(s)), field_goal, punt: next(puntOutcomes(fit.punt, s)) };
    const [run, pass] = ([0, 1] as const).map((call) =>
      next(
        endingsOf(fit.early, call, { ...s, down: moment, seconds: s.secondsLeft }).map(
          ({ result, chance, spot }): Outcome => ({
            result,
            chance,
            seconds: 0,
            ...(result === "first_down" || result === "next_down" || result === "turnover"
              ? { spot }
              : {}),
          }),
        ),
      ),
    );
    return { run: run!, pass: pass!, field_goal };
  };
}
