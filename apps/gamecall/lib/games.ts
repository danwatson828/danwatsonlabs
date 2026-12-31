/** Past games, as written by pipelines/nfl/games/export.py. Chances are out of 1,000. */
import { asThen, type League, type Situation } from "@dwl/gamecall-engine";
import type { Choice } from "./coaches";
import { happened, ordinal, spot } from "./coach-text";

export interface Listed {
  id: string;
  season: number;
  week: number;
  playoffs: boolean;
  /** Today's team codes. */
  home: string;
  away: string;
  score: [home: number, away: number];
  coaches: [home: string, away: string];
  neutral: boolean;
  /** Points the home team was favored by. */
  spread: number;
  /** Points the home team gained on the other by its decisions, and the part from calls that
   * weren't clear. */
  swing: [number, number];
  second_half: number;
}

/** [quarter, clock, home has the ball, home score, away score, down, to go, line, home timeouts,
 * away timeouts, kind, flags, yards, home chance, change, with a run, with a pass] */
type PlayRow = (number | null)[];
/** [options, the one chosen, label, given up, whether the main tool agrees, outcome, play id] */
type DecisionRow = [(number | null)[], number, 0 | 1 | 2, number, 0 | 1, string, number];

export interface GameFile extends Listed {
  roof: Situation["roof"];
  /** The first and last play in the last 2:15 with the score within 8. */
  weak: [number, number] | null;
  plays: PlayRow[];
  decisions: Record<string, DecisionRow>;
}

const KINDS = [
  "run",
  "scramble",
  "complete",
  "incomplete",
  "sack",
  "interception",
  "spike",
  "kneel",
  "punt",
  "field_goal",
  "extra_point",
  "two_point",
  "kickoff",
  "penalty",
  "other",
] as const;
const FLAGS = [
  "first_down",
  "touchdown",
  "their_touchdown",
  "fumble_lost",
  "safety",
  "good",
  "penalty",
  "recovered",
  "touchback",
] as const;
const TRY = 5;

export interface Call {
  options: [Choice, number][];
  chosen: Choice;
  label: "none" | "close" | "clear";
  /** Points given up against the best option. */
  cost: number;
  opens: boolean;
  outcome: string;
  /** The play as the coach pages name it. */
  id: number;
}
export interface Play {
  index: number;
  quarter: number;
  clock: number;
  homeBall: boolean;
  score: [home: number, away: number];
  /** 0 on a kickoff, 5 on a try. */
  down: number;
  toGo: number;
  line: number;
  timeouts: [home: number, away: number];
  kind: (typeof KINDS)[number];
  flags: Set<(typeof FLAGS)[number]>;
  yards: number;
  /** The home team's chance of winning before the play, as a percentage. Null: the model has none. */
  chance: number | null;
  change: number | null;
  run: number | null;
  pass: number | null;
  call: Call | null;
  /** The model's weakest spot: the last 2:15 of a close game, but not the calls it can label. */
  weak: boolean;
}

const percent = (x: number | null | undefined) => (x === null || x === undefined ? null : x / 10);

export function playsOf(game: GameFile): Play[] {
  return game.plays.map((row, index) => {
    const n = row as number[];
    const made = game.decisions[index];
    const names: Choice[] =
      n[5] === TRY ? ["extra_point", "two_point"] : ["go", "field_goal", "punt"];
    return {
      index,
      quarter: n[0]!,
      clock: n[1]!,
      homeBall: n[2] === 1,
      score: [n[3]!, n[4]!],
      down: n[5]!,
      toGo: n[6]!,
      line: n[7]!,
      timeouts: [n[8]!, n[9]!],
      kind: KINDS[n[10]!]!,
      flags: new Set(FLAGS.filter((_, i) => n[11]! & (1 << i))),
      yards: n[12]!,
      chance: percent(row[13]),
      change: percent(row[14]),
      run: percent(row[15]),
      pass: percent(row[16]),
      weak:
        game.weak !== null &&
        index >= game.weak[0] &&
        index <= game.weak[1] &&
        !(made && made[2] > 0),
      call: made
        ? {
            options: made[0].flatMap((v, i) => (v === null ? [] : [[names[i]!, v / 10]])) as [
              Choice,
              number,
            ][],
            chosen: names[made[1]]!,
            label: (["none", "close", "clear"] as const)[made[2]],
            cost: made[3] / 10,
            opens: made[4] === 1,
            outcome: made[5],
            id: made[6],
          }
        : null,
    };
  });
}

// --- In words ------------------------------------------------------------------------------------

export const clockText = (p: Pick<Play, "quarter" | "clock">) =>
  `${p.quarter > 4 ? "OT" : ordinal(p.quarter)} ${Math.floor(p.clock / 60)}:${String(p.clock % 60).padStart(2, "0")}`;

export function downText(p: Play): string {
  if (p.down === 0) return "Kickoff";
  if (p.down === TRY) return "After a touchdown";
  return `${ordinal(p.down)} and ${p.toGo >= p.line ? "goal" : p.toGo} at ${p.line === 50 ? "" : "the "}${spot(p.line)}`;
}

const yards = (n: number) => `${Math.abs(n)} yard${Math.abs(n) === 1 ? "" : "s"}`;
const gained = (n: number) =>
  n > 0 ? `for ${yards(n)}` : n < 0 ? `for a loss of ${-n}` : "for no gain";

/** What happened, in our own words, from the data's fields. `us` had the ball or received the kick. */
export function playText(p: Play, game: Listed): string {
  const [us, them] = p.homeBall ? [game.home, game.away] : [game.away, game.home];
  if (p.call) return `${us} ${happened({ choice: p.call.chosen, outcome: p.call.outcome })}`;
  if (p.kind === "kickoff") {
    const end = p.flags.has("touchdown")
      ? `, and ${us} returned it for a touchdown`
      : p.flags.has("recovered") || p.flags.has("fumble_lost")
        ? " and got the ball back"
        : "";
    return `${them} kicked off${end}`;
  }
  if (p.kind === "penalty") return `${us} had a play wiped out by a penalty`;
  const did = {
    run: `ran ${gained(p.yards)}`,
    scramble: `scrambled ${gained(p.yards)}`,
    complete: `completed a pass ${gained(p.yards)}`,
    incomplete: "threw an incomplete pass",
    sack: `took a sack ${gained(p.yards)}`,
    interception: "threw an interception",
    spike: "spiked the ball",
    kneel: "took a knee",
    punt: "punted",
    field_goal: `${p.flags.has("good") ? "made" : "missed"} a field goal`,
    extra_point: `${p.flags.has("good") ? "made" : "missed"} the extra point`,
    two_point: `${p.flags.has("good") ? "made" : "failed"} the two-point try`,
    other: "ran a play",
  }[p.kind];
  const then = p.flags.has("touchdown")
    ? " and scored a touchdown"
    : p.flags.has("their_touchdown")
      ? `, and ${them} returned it for a touchdown`
      : p.flags.has("fumble_lost")
        ? " and lost a fumble"
        : p.flags.has("safety")
          ? ", a safety"
          : p.flags.has("first_down")
            ? ", a first down"
            : "";
  return `${us} ${did}${then}`;
}

/** The home side's gain from clear calls alone. The rest is close, or where the model is weakest. */
export const clearSwing = ({ swing }: Pick<Listed, "swing">) => swing[0] - swing[1];

/** What clear calls did for either side, in one sentence. */
export function clearText(game: Listed): string {
  const by = clearSwing(game);
  return Math.abs(by) < 0.05
    ? "On clear calls, the model estimates neither side gained on the other."
    : `On clear calls, the model estimates ${by > 0 ? game.home : game.away} gained ${Math.abs(by).toFixed(1)} points of win probability on the other side.`;
}

export const whenText = ({
  season,
  playoffs,
  week,
}: Pick<Listed, "season" | "playoffs" | "week">) =>
  `${season} ${playoffs ? "playoffs" : `week ${week}`}`;

// --- Opening a play in the main tool -------------------------------------------------------------

/** The play as the main tool holds it, or null if the tool doesn't have the teams. */
export function toSituation(game: GameFile, p: Play, league: League): Situation | null {
  const home = asThen(league, game.home, game.season);
  const away = asThen(league, game.away, game.season);
  if (!home || !away || p.quarter > 4) return null;
  return {
    moment: p.down === TRY ? "try" : (p.down as 1 | 2 | 3 | 4),
    team: { home, away },
    score: { home: p.score[0], away: p.score[1] },
    timeouts: { home: p.timeouts[0], away: p.timeouts[1] },
    ball: p.homeBall ? "home" : "away",
    quarter: p.quarter as Situation["quarter"],
    firstDrive: true,
    minutes: Math.floor(p.clock / 60),
    seconds: p.clock % 60,
    yardsToGoal: p.line,
    yardsToGo: Math.max(p.toGo, 1),
    secondHalfKick: game.second_half ? "home" : "away",
    neutral: game.neutral,
    roof: game.roof,
    spread: game.spread,
  };
}
