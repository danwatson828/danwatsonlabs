/** What the reader sets, whether it can happen, and how to say it. */
import type { Fourth, Moment, Roof } from "./fourth";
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
  quarter: 1 | 2 | 3 | 4;
  /** Time left in the quarter. */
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

/** Seconds of regulation played, for a timeline. */
export const played = (s: Pick<Situation, "quarter" | "minutes" | "seconds">) =>
  s.quarter * QUARTER - s.minutes * 60 - s.seconds;
export function playedTo(s: Situation, elapsed: number): Situation {
  const at = within(Math.round(elapsed), 1, 4 * QUARTER - 1);
  const quarter = (Math.floor(at / QUARTER) + 1) as Situation["quarter"];
  // The second half opens with a kickoff, so its first fourth down comes a little later.
  const left = Math.min(quarter * QUARTER - at, quarter === 3 ? QUARTER - 5 : QUARTER);
  return { ...s, quarter, minutes: Math.floor(left / 60), seconds: left % 60 };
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
  else if (clock > QUARTER) why.push("A quarter is only 15 minutes long.");
  else if (clock === 0)
    why.push("At 0:00 the quarter is over, so there's no play left to call. Try 0:01 or more.");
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
  if (!whole(s.timeouts.home, 0, 3) || !whole(s.timeouts.away, 0, 3))
    why.push("Each team has 0 to 3 timeouts.");
  for (const side of ["away", "home"] as const)
    if (!whole(s.score[side], 0, 99)) why.push("Scores run from 0 to 99.");
    else if (s.score[side] === 1)
      why.push(`${label(s, side)} can't have 1 point. The smallest score is a 2-point safety.`);
  if (same(s.team.home, s.team.away)) why.push("A team can't play itself.");
  if (s.spread !== null && !(Math.abs(s.spread) <= 30)) why.push("The spread stops at 30 points.");
  return why;
}

export const margin = (s: Situation) => s.score[s.ball] - s.score[other(s.ball)];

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
    secondsLeft: s.minutes * 60 + s.seconds + (s.quarter % 2 ? QUARTER : 0),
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

export function situationText(s: Situation): string {
  const by = margin(s);
  const [us, them] = [s.score[s.ball], s.score[other(s.ball)]];
  const score = by === 0 ? `tied ${us}–${them}` : `${by > 0 ? "up" : "down"} ${us}–${them}`;
  const spot = spotText(s);
  const where = onDowns(s.moment) ? ` at ${spot === "midfield" ? spot : `the ${spot}`}` : "";
  return `${label(s, s.ball)} ${score}, ${downText(s)}${where}, ${clockText(s)} left in the ${ORDINAL[s.quarter - 1]}`;
}
