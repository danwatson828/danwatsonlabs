/** What the reader sets, whether it can happen, and how to say it. */
import type { Fourth, Moment, Roof } from "./fourth";
import { DEFICITS, OVERTIME } from "./overtime";
import { pregame, team, type League, type TeamSeason } from "./teams";

export type Side = "home" | "away";
export const other = (side: Side): Side => (side === "home" ? "away" : "home");

export interface Situation {
  moment: Moment;
  team: Record<Side, TeamSeason>;
  score: Record<Side, number>;
  timeouts: Record<Side, number>;
  /** Who has the ball, and so who is deciding. */
  ball: Side;
  /** 5 is overtime. */
  quarter: 1 | 2 | 3 | 4 | 5;
  /** In a level overtime: is this the first possession, or does the next score win? */
  firstDrive: boolean;
  /** Time left in the quarter, or in overtime. */
  minutes: number;
  seconds: number;
  yardsToGoal: number;
  yardsToGo: number;
  secondHalfKick: Side;
  neutral: boolean;
  roof: Roof;
  /** Points the home team is favored by. Null: whatever this season's lines say. */
  spread: number | null;
}

export const DEFAULT: Situation = {
  moment: 4,
  team: { home: { code: "KC", year: 2026 }, away: { code: "BUF", year: 2026 } },
  score: { home: 20, away: 20 },
  timeouts: { home: 3, away: 3 },
  ball: "home",
  quarter: 4,
  firstDrive: true,
  minutes: 8,
  seconds: 30,
  yardsToGoal: 42,
  yardsToGo: 2,
  secondHalfKick: "home",
  neutral: false,
  roof: "outdoors",
  spread: null,
};

const QUARTER = 900;
/** A series starts at the 1 or farther out and needs ten yards, so no line to gain is closer. */
const FARTHEST_LINE = 89;

// --- Changes that keep the rest possible ---------------------------------------------------------

export const fewestToGo = (yardsToGoal: number) => Math.max(1, yardsToGoal - FARTHEST_LINE);
const within = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high);

/** Whether the ball can be put anywhere. A try and a kickoff have their own spots. */
export const onDowns = (m: Moment): m is 1 | 2 | 3 | 4 => typeof m === "number";

/** A new series starts with ten to go, or the goal line if that's closer. */
export function setMoment(s: Situation, moment: Moment): Situation {
  // A touchdown's six points change what overtime is about, so there they come with the moment.
  if (s.quarter === 5 && (moment === "try") !== (s.moment === "try")) {
    const ours = Math.max(s.score[s.ball] + (moment === "try" ? 6 : -6), 0);
    return { ...s, moment, score: { ...s.score, [s.ball]: ours } };
  }
  if (moment !== 1 || s.moment === 1) return { ...s, moment };
  return moveLine({ ...s, moment }, 10);
}

/** Moves the ball and keeps the distance, unless the goal line is in the way. */
export function moveBall(s: Situation, to: number): Situation {
  const yardsToGoal = within(Math.round(to), 1, 99);
  return {
    ...s,
    yardsToGoal,
    yardsToGo: within(s.yardsToGo, fewestToGo(yardsToGoal), yardsToGoal),
  };
}

export const moveLine = (s: Situation, yardsToGo: number): Situation => ({
  ...s,
  yardsToGo: within(Math.round(yardsToGo), fewestToGo(s.yardsToGoal), s.yardsToGoal),
});

const same = (a: TeamSeason, b: TeamSeason) => a.code === b.code && a.year === b.year;

/** The roofs a game can have: the home stadium's, or either kind at a neutral site. */
export const roofs = (s: Situation, league: League): Roof[] =>
  s.neutral ? ["outdoors", "dome"] : team(league, s.team.home).roofs;

const withRoof = (s: Situation, league: League): Situation => {
  const can = roofs(s, league);
  return can.includes(s.roof) ? s : { ...s, roof: can[0]! };
};

/** Puts a team on a side. Picking the other side's team swaps them. A new home brings its roof. */
export function pickTeam(s: Situation, side: Side, pick: TeamSeason, league: League): Situation {
  const teams = { ...s.team, [side]: pick };
  if (same(teams.home, teams.away)) teams[other(side)] = s.team[side];
  const next = { ...s, team: teams, spread: null };
  if (s.neutral || same(teams.home, s.team.home)) return next;
  return { ...next, roof: roofs(next, league)[0]! };
}

export const setNeutral = (s: Situation, neutral: boolean, league: League): Situation =>
  withRoof({ ...s, neutral }, league);

/** What to call a side. The year is added only when both sides are the same team. */
export function label(s: Situation, side: Side): string {
  const { code, year } = s.team[side];
  return s.team[other(side)].code === code ? `${code} ’${String(year).slice(2)}` : code;
}

const GAME = 4 * QUARTER;
/** How much of the clock there is, before this quarter or overtime started and by its end. */
export const span = (s: Pick<Situation, "quarter">): [start: number, end: number] =>
  s.quarter === 5 ? [GAME, GAME + OVERTIME] : [0, GAME];

/** Seconds played, for a timeline. Overtime starts at 3,600. */
export const played = (s: Pick<Situation, "quarter" | "minutes" | "seconds">) =>
  (s.quarter === 5 ? span(s)[1] : s.quarter * QUARTER) - s.minutes * 60 - s.seconds;
/** Moves the clock, within regulation or within overtime. */
export function playedTo(s: Situation, elapsed: number): Situation {
  const [start, end] = span(s);
  const at = within(Math.round(elapsed), start + 1, end - 1);
  if (s.quarter === 5) {
    const left = end - at;
    return { ...s, minutes: Math.floor(left / 60), seconds: left % 60 };
  }
  const quarter = (Math.floor(at / QUARTER) + 1) as Situation["quarter"];
  // The second half opens with a kickoff, so its first fourth down comes a little later.
  const left = Math.min(quarter * QUARTER - at, quarter === 3 ? QUARTER - 5 : QUARTER);
  return { ...s, quarter, minutes: Math.floor(left / 60), seconds: left % 60 };
}

/** Overtime's opening kickoff takes a few seconds, so nobody faces a fourth down before this. */
const OPENED = 540;
/** Timeouts each team has. */
export const mostTimeouts = (s: Pick<Situation, "quarter">) => (s.quarter === 5 ? 2 : 3);
/** The points a team can be ahead by, or behind, and still have a call to make in overtime. */
const canBe = (moment: Moment, by: number) =>
  moment === "try" ? by === 6 || (by <= 0 && by >= -2) : by === 0 || DEFICITS.includes(-by);

/** Changes the quarter. Overtime has its own clock, timeouts and scores, so it brings those. */
export function setQuarter(s: Situation, quarter: Situation["quarter"]): Situation {
  if (quarter !== 5 || s.quarter === 5) return { ...s, quarter };
  const moment = s.moment === "try" ? "try" : 4;
  const next: Situation = {
    ...setMoment(s, moment),
    quarter,
    firstDrive: true,
    timeouts: { home: Math.min(s.timeouts.home, 2), away: Math.min(s.timeouts.away, 2) },
  };
  if (s.minutes * 60 + s.seconds > OPENED) Object.assign(next, { minutes: 5, seconds: 0 });
  if (canBe(moment, margin(s))) return next;
  const theirs = s.score[other(s.ball)];
  return { ...next, score: { ...s.score, [s.ball]: theirs + (moment === "try" ? 6 : 0) } };
}

/** A clock typed without its colon, as phones' number pads have none: 830 is 8:30, and 8 is 8:00. */
export function parseDigits(text: string): Pick<Situation, "minutes" | "seconds"> | null {
  const typed = text.trim();
  if (!/^\d{1,4}$/.test(typed)) return null;
  if (typed.length < 3) return { minutes: Number(typed), seconds: 0 };
  return { minutes: Number(typed.slice(0, -2)), seconds: Number(typed.slice(-2)) };
}

export function parseClock(text: string): Pick<Situation, "minutes" | "seconds"> | null {
  const found = /^\s*(\d{1,2})?\s*:\s*(\d{1,2})\s*$/.exec(text);
  return found ? { minutes: Number(found[1] ?? 0), seconds: Number(found[2]) } : null;
}

// --- What can't happen ---------------------------------------------------------------------------

/** Why this can't happen, in plain words. Empty when it can. */
export function problems(s: Situation): string[] {
  const why: string[] = [];
  const whole = (x: number, low: number, high: number) =>
    Number.isInteger(x) && x >= low && x <= high;
  const clock = s.minutes * 60 + s.seconds;
  if (!Number.isInteger(s.minutes) || s.minutes < 0 || !Number.isInteger(s.seconds))
    why.push("The clock needs whole minutes and seconds.");
  else if (s.seconds < 0 || s.seconds > 59) why.push("Seconds run from 0 to 59.");
  else if (s.quarter === 5 && clock > OVERTIME) why.push("Overtime is only 10 minutes long.");
  else if (s.quarter === 5 && clock === OVERTIME)
    why.push("Overtime opens with a kickoff, so there's no call to make at 10:00 yet.");
  else if (clock > QUARTER) why.push("A quarter is only 15 minutes long.");
  else if (clock === 0)
    why.push(
      s.quarter === 5
        ? "At 0:00 overtime is over. Try 0:01 or more."
        : "At 0:00 the quarter is over, so there's no play left to call. Try 0:01 or more.",
    );
  else if (
    clock === QUARTER &&
    (s.quarter === 1 || s.quarter === 3) &&
    s.moment !== 1 &&
    s.moment !== "kickoff"
  )
    why.push(
      `A half opens with a kickoff, so it can't be ${onDowns(s.moment) ? `${ORDINAL[s.moment - 1]} down` : "after a touchdown"} at 15:00.`,
    );

  const { home, away } = s.score;
  if (home + away > 0 && s.quarter === 1 && clock === QUARTER)
    why.push("At 15:00 in the first quarter nobody has scored yet. Make it 0–0 or move the clock.");
  else if (s.moment === "kickoff" && home + away === 0 && clock < QUARTER)
    why.push(
      "A kickoff opens a half or follows a score. At 0–0, set the clock to 15:00 in the 1st or 3rd.",
    );

  if (s.quarter === 5) {
    if (s.moment !== 4 && s.moment !== "try")
      why.push("In overtime this tool covers fourth downs and the choice after a touchdown.");
    else if (s.moment === "try" && margin(s) === 6 && !s.firstDrive)
      why.push("The next score wins here, so a touchdown ends the game. There's no try.");
    else if (!canBe(s.moment, margin(s)))
      why.push(
        s.moment === "try"
          ? "In overtime there's a try only if the game isn't over: with the first team up 6, or a team that trailed now level or behind by 1 or 2."
          : "That score would end overtime, or can't happen in it. A team with the ball is level, or down 3, 6, 7 or 8 on its one drive to answer.",
      );
  }
  if (s.moment === "try" && s.score[s.ball] < 6)
    why.push(
      `${label(s, s.ball)} just scored a touchdown, so its score includes those 6 points. Make it 6 or more.`,
    );
  else if (s.moment === "try" && s.score[s.ball] === 7)
    why.push(
      `${label(s, s.ball)} can't have 7 right after a touchdown. That would mean 1 point before it, and no team can have 1.`,
    );
  if (!onDowns(s.moment)) {
    // The ball is spotted by rule.
  } else if (!whole(s.yardsToGoal, 1, 99))
    why.push("The ball has to be between the two goal lines.");
  else if (!whole(s.yardsToGo, 1, 99)) why.push("There has to be at least 1 yard to go.");
  else if (s.yardsToGo > s.yardsToGoal)
    why.push(
      `It can't be ${ORDINAL[s.moment - 1]} and ${s.yardsToGo} here: the goal line is only ${yards(s.yardsToGoal)} away. Use ${yards(s.yardsToGoal)} to go or fewer.`,
    );
  else if (s.yardsToGo < fewestToGo(s.yardsToGoal))
    why.push(
      `It can't be ${ORDINAL[s.moment - 1]} and ${s.yardsToGo} this far back. A first down needs ten yards, so the line to gain is never inside a team's own 11. Use ${fewestToGo(s.yardsToGoal)} yards to go or more.`,
    );
  const most = mostTimeouts(s);
  if (!whole(s.timeouts.home, 0, most) || !whole(s.timeouts.away, 0, most))
    why.push(
      most === 3 ? "Each team has 0 to 3 timeouts." : "Each team gets 2 timeouts in overtime.",
    );
  for (const side of ["away", "home"] as const)
    if (!whole(s.score[side], 0, 99)) why.push("Scores run from 0 to 99.");
    else if (s.score[side] === 1)
      why.push(`${label(s, side)} can't have 1 point. The smallest score is a 2-point safety.`);
  if (same(s.team.home, s.team.away)) why.push("A team can't play itself.");
  if (s.spread !== null && !(Math.abs(s.spread) <= 30)) why.push("The spread stops at 30 points.");
  return why;
}

export const margin = (s: Situation) => s.score[s.ball] - s.score[other(s.ball)];

/** Where overtime stands. Only a level game on fourth down leaves it open. */
export function stage(s: Situation): NonNullable<Fourth["possession"]> {
  const by = margin(s);
  if (s.moment === "try") return by === 6 ? 1 : 2;
  return by < 0 ? 2 : s.firstDrive ? 1 : 3;
}

export interface Line {
  /** Points the home team is favored by. */
  spread: number;
  total: number;
}

/** The line in use: the reader's, or the one this season's games suggest. */
export function line(s: Situation, league: League): Line {
  const usual = pregame(league, s.team.home, s.team.away, s.neutral);
  return { spread: s.spread ?? usual.spread, total: usual.total };
}

/** How big a favorite a spread makes a team, in plain words. */
export function favoriteText(spread: number): string {
  const by = Math.abs(spread);
  if (by === 0) return "Even teams";
  return by <= 3
    ? "Slight favorite"
    : by <= 7
      ? "Solid favorite"
      : by <= 13.5
        ? "Big favorite"
        : "Huge favorite";
}

export const toFourth = (s: Situation, league: League): Fourth => stateOf(s, line(s, league));

/** The state with the point spread and total already known. The reader's own spread still wins. */
export function stateOf(s: Situation, usual: Line): Fourth {
  const { total } = usual;
  const spread = s.spread ?? usual.spread;
  const home = s.ball === "home";
  return {
    moment: s.moment,
    quarter: s.quarter,
    ...(s.quarter === 5 ? { possession: stage(s) } : {}),
    secondsLeft: s.minutes * 60 + s.seconds + (s.quarter % 2 && s.quarter < 5 ? QUARTER : 0),
    scoreDiff: margin(s),
    favoredBy: home ? spread : -spread || 0,
    total,
    yardsToGoal: s.yardsToGoal,
    yardsToGo: s.yardsToGo,
    roof: s.roof,
    home: s.neutral ? 0.5 : home ? 1 : 0,
    timeouts: s.timeouts[s.ball],
    opponentTimeouts: s.timeouts[other(s.ball)],
    receivesSecondHalf: s.quarter <= 2 ? s.secondHalfKick === s.ball : null,
  };
}

// --- In words ------------------------------------------------------------------------------------

export const yards = (n: number) => `${n} yard${n === 1 ? "" : "s"}`;

/** "BUF 42", as a scoreboard has it. */
export function spotText(s: Situation, yardsToGoal = s.yardsToGoal): string {
  if (yardsToGoal === 50) return "midfield";
  return yardsToGoal > 50
    ? `${label(s, s.ball)} ${100 - yardsToGoal}`
    : `${label(s, other(s.ball))} ${yardsToGoal}`;
}

const ORDINAL = ["1st", "2nd", "3rd", "4th"];

export function downText(s: Pick<Situation, "moment" | "yardsToGo" | "yardsToGoal">): string {
  if (s.moment === "try") return "after a touchdown";
  if (s.moment === "kickoff") return "kicking off";
  return `${ORDINAL[s.moment - 1]} and ${s.yardsToGo === s.yardsToGoal ? "goal" : s.yardsToGo}`;
}

export const clockText = (s: Pick<Situation, "minutes" | "seconds">) =>
  `${s.minutes}:${String(s.seconds).padStart(2, "0")}`;

/** "8:30 left in the 4th" */
export const timeText = (s: Pick<Situation, "minutes" | "seconds" | "quarter">) =>
  `${clockText(s)} left in ${s.quarter === 5 ? "overtime" : `the ${ORDINAL[s.quarter - 1]}`}`;

/** What makes one overtime drive different from another. Empty in regulation. */
export function stageText(s: Situation): string {
  if (s.quarter < 5) return "";
  return { 1: "first possession", 2: "answering a score", 3: "next score wins" }[stage(s)];
}

export function situationText(s: Situation): string {
  const by = margin(s);
  const [us, them] = [s.score[s.ball], s.score[other(s.ball)]];
  const score = by === 0 ? `tied ${us}–${them}` : `${by > 0 ? "up" : "down"} ${us}–${them}`;
  const spot = spotText(s);
  const where = onDowns(s.moment) ? ` at ${spot === "midfield" ? spot : `the ${spot}`}` : "";
  return `${label(s, s.ball)} ${score}, ${downText(s)}${where}, ${[timeText(s), stageText(s)].filter(Boolean).join(", ")}`;
}
