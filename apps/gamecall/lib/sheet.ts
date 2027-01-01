/**
 * The call sheet: for one matchup and moment, how many yards to go are worth going for from each
 * spot and score, and when to go for two. Every cell is the same answer the call page gives.
 */
import {
  conclude,
  FLOOR,
  line,
  team,
  toFourth,
  type Action,
  type Answer,
  type Fourth,
  type League,
  type Side,
  type Situation,
  type TeamSeason,
  type Values,
} from "@dwl/gamecall-engine";

export interface Setup {
  us: TeamSeason;
  them: TeamSeason;
  /** Where we play. */
  site: Side | "neutral";
  time: TimeId;
}

/**
 * The moments a card covers. Nothing under five minutes: close to the end the model is too hopeful
 * about some long fourth downs (at 3:00, tied, it leans toward going on 4th and 10 from its own 10).
 */
export const TIMES = [
  { id: "first", name: "1st half", text: "10:00 left in the 2nd", quarter: 2, minutes: 10 },
  { id: "third", name: "3rd", text: "7:30 left in the 3rd", quarter: 3, minutes: 7, seconds: 30 },
  { id: "ten", name: "4th 10:00", text: "10:00 left in the 4th", quarter: 4, minutes: 10 },
  { id: "five", name: "4th 5:00", text: "5:00 left in the 4th", quarter: 4, minutes: 5 },
] as const;
export type TimeId = (typeof TIMES)[number]["id"];

/** Points ahead (or behind) before the play. */
export const MARGINS = [-10, -7, -3, 0, 3, 7, 10] as const;
/** Yards to the goal line, from the other team's 5 back to our own 10. */
export const SPOTS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90];
/** The farthest distance on the card. Past it the card says "10 or more". */
export const FARTHEST = 10;
/** Points ahead (or behind) right after our touchdown, before the try. */
export const TRIES = Array.from({ length: 29 }, (_, i) => i - 14);

const THEIRS = 30;

/** The call page's situation for a cell, so a tap can open it. */
export function situationOf(
  setup: Setup,
  margin: number,
  at: { yardsToGoal: number; yardsToGo: number } | "try",
  league: League,
): Situation {
  const { us, them, site, time } = setup;
  const clock = TIMES.find((t) => t.id === time)!;
  const ball: Side = site === "away" ? "away" : "home";
  const teams = ball === "home" ? { home: us, away: them } : { home: them, away: us };
  return {
    moment: at === "try" ? "try" : 4,
    team: teams,
    score:
      ball === "home"
        ? { home: THEIRS + margin, away: THEIRS }
        : { home: THEIRS, away: THEIRS + margin },
    timeouts: { home: 3, away: 3 },
    ball,
    quarter: clock.quarter,
    firstDrive: true,
    minutes: clock.minutes,
    seconds: "seconds" in clock ? clock.seconds : 0,
    yardsToGoal: at === "try" ? 2 : at.yardsToGoal,
    yardsToGo: at === "try" ? 2 : at.yardsToGo,
    // The coin decides who gets the ball after halftime. The card assumes they do.
    secondHalfKick: ball === "home" ? "away" : "home",
    neutral: site === "neutral",
    roof: site === "neutral" ? "outdoors" : team(league, teams.home).roofs[0]!,
    spread: null,
  };
}

export interface Cell {
  /** Going comes out ahead with this many yards to go or fewer. 0 if it never does. */
  go: number;
  /** It's a clear call up to here, never past `go`. Null until that's worked out. */
  clear: number | null;
  /** What comes out ahead past that, or null when going holds to the edge of the card. */
  then: Action | null;
}

type Engine = (s: Fourth) => Answer;
type Draw = (s: Fourth) => { values: Values };

/**
 * One spot and score: the distance where going stops being right, and where it stops being clear.
 * Without the refits, which take most of the time, only the first.
 */
export function cellOf(
  at: (yardsToGo: number) => Fourth,
  most: number,
  main: Engine,
  draws: Draw[] | null,
): Cell {
  const kicks = (v: Values) => [v.field_goal ?? -1, v.punt ?? -1] as const;
  let go = 0;
  let then: Action | null = null;
  const answers: Answer[] = [];
  while (go < most) {
    const answer = main(at(go + 1));
    const [field_goal, punt] = kicks(answer.values);
    if (answer.values.go! <= Math.max(field_goal, punt)) {
      then = field_goal > punt ? "field_goal" : "punt";
      break;
    }
    answers.push(answer);
    go++;
  }
  if (!draws) return { go, clear: null, then };
  const sure = (yardsToGo: number) => {
    const s = at(yardsToGo);
    const { summary } = conclude(
      s,
      answers[yardsToGo - 1]!,
      draws.map((d) => d(s).values),
    );
    return !summary.rows[0]!.tooClose;
  };
  // A shorter distance is always the surer one, so halve the span until the edge is found.
  let [clear, unclear] = [0, go + 1];
  while (unclear - clear > 1) {
    const middle = Math.floor((clear + unclear) / 2);
    if (sure(middle)) clear = middle;
    else unclear = middle;
  }
  return { go, clear, then };
}

export interface Try {
  /** What comes out ahead, or "even" when it's by less than is worth calling an edge. */
  best: "go_two" | "kick_one" | "even";
  /** Whether it's a clear call. Null until that's worked out. */
  clear: boolean | null;
}
export function tryOf(s: Fourth, main: Engine, draws: Draw[] | null): Try {
  const answer = main(s);
  const gap = answer.values.go_two! - answer.values.kick_one!;
  const best = Math.abs(gap) < FLOOR ? "even" : gap > 0 ? "go_two" : "kick_one";
  if (!draws) return { best, clear: null };
  const { summary } = conclude(
    s,
    answer,
    draws.map((d) => d(s).values),
  );
  return { best, clear: summary.close.length === 0 };
}

/** Farthest distance to look at from a spot: to the goal line, or the edge of the card. */
export const mostFrom = (yardsToGoal: number) => Math.min(FARTHEST, yardsToGoal);

/** "4", "10+", or "Any" when that's all the way to the goal line. */
export const yardsText = (yards: number, most: number) =>
  yards === 0 ? "–" : yards < most ? String(yards) : most < FARTHEST ? "Any" : `${FARTHEST}+`;
/** How far a box's number can be trusted. */
export const sureText = ({ go, clear }: Cell, most: number) =>
  clear === null || go === 0
    ? ""
    : clear === go
      ? "clear"
      : clear === 0
        ? "close"
        : `clear to ${yardsText(clear, most)}`;

/** "Own 35", "Midfield", "Opp 20". */
export const spotName = (yardsToGoal: number) =>
  yardsToGoal === 50
    ? "Midfield"
    : yardsToGoal > 50
      ? `Own ${100 - yardsToGoal}`
      : `Opp ${yardsToGoal}`;
export const marginName = (m: number) => (m === 0 ? "Tied" : m < 0 ? `Down ${-m}` : `Up ${m}`);

export type Job = { kind: "spot"; margin: number; spot: number } | { kind: "try"; margin: number };
export const keyOf = (j: Job) => (j.kind === "try" ? `t${j.margin}` : `${j.margin}:${j.spot}`);

/** Every cell of a card, the ones a phone shows first. */
export function jobs(): Job[] {
  const order = [0, -3, 3, -7, 7, -10, 10];
  return [
    ...SPOTS.flatMap((spot) =>
      order.slice(0, 5).map((margin) => ({ kind: "spot" as const, margin, spot })),
    ),
    ...TRIES.map((margin) => ({ kind: "try" as const, margin })),
    ...SPOTS.flatMap((spot) =>
      order.slice(5).map((margin) => ({ kind: "spot" as const, margin, spot })),
    ),
  ];
}

export function work(job: Job, setup: Setup, league: League, main: Engine, draws: Draw[] | null) {
  if (job.kind === "try")
    return tryOf(toFourth(situationOf(setup, job.margin, "try", league), league), main, draws);
  const at = (yardsToGo: number) =>
    toFourth(situationOf(setup, job.margin, { yardsToGoal: job.spot, yardsToGo }, league), league);
  return cellOf(at, mostFrom(job.spot), main, draws);
}

/** The pregame line from our side: points we're favored by. */
export function favored(setup: Setup, league: League) {
  const s = situationOf(setup, 0, "try", league);
  const { spread } = line(s, league);
  return s.ball === "home" ? spread : -spread || 0;
}
