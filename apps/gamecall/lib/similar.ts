/**
 * Past decisions from spots like the reader's, packed by pipelines/nfl/similar.py. They're
 * evidence beside the answer. The model doesn't use this file, and nothing here estimates a chance.
 */
import { margin, played, type Situation } from "@dwl/gamecall-engine";
import type { Choice } from "./coaches";
import { happened, spot } from "./coach-text";

// --- The packed plays ----------------------------------------------------------------------------

interface Result {
  choice: Choice;
  outcome: string;
  /** Null for a punt, which has no success or failure. */
  success: boolean | null;
  fake: boolean;
  /** The other team scored on the play. */
  scoredOn: boolean;
}
interface Game {
  id: string;
  season: number;
  week: number;
  playoffs: boolean;
  neutral: boolean;
  /** Today's team codes. */
  away: string;
  home: string;
}
export interface Past {
  game: Game;
  /** The play as its game page names it. */
  call: number;
  /** Seconds played. Overtime starts at 3,600. */
  elapsed: number;
  home: boolean;
  score: [us: number, them: number];
  toGoal: number;
  /** 0 on a try. */
  toGo: number;
  result: Result;
}
interface Head {
  plays: number;
  columns: string[];
  games: string[];
  playoffs: number[];
  neutral: number[];
  today: Record<string, string>;
  results: [Choice, string, boolean | null, boolean, boolean][];
}

/** Reads an already gunzipped file. */
export function unpack(buffer: ArrayBuffer): Past[] {
  const size = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Head;
  const column = (name: string) =>
    new Uint8Array(buffer, 4 + size + head.columns.indexOf(name) * head.plays, head.plays);
  const [game, callHigh, callLow, elapsedHigh, elapsedLow] = [
    "game",
    "call_high",
    "call_low",
    "elapsed_high",
    "elapsed_low",
  ].map(column) as [Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array];
  const [home, us, them, toGoal, toGo, result] = [
    "home",
    "us",
    "them",
    "to_goal",
    "to_go",
    "result",
  ].map(column) as [Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array];
  const games = head.games.map((id, i): Game => {
    const [season, week, away, at] = id.split("_") as [string, string, string, string];
    return {
      id,
      season: Number(season),
      week: Number(week),
      playoffs: head.playoffs.includes(i),
      neutral: head.neutral.includes(i),
      away: head.today[away] ?? away,
      home: head.today[at] ?? at,
    };
  });
  const results = head.results.map(([choice, outcome, success, fake, scoredOn]): Result => ({
    choice,
    outcome,
    success,
    fake,
    scoredOn,
  }));
  // Stored as steps from the play before, in 16 bits.
  let [g, call, elapsed] = [0, 0, 0];
  return Array.from({ length: head.plays }, (_, i) => {
    g += game[i]!;
    call = (call + callHigh[i]! * 256 + callLow[i]!) & 0xffff;
    elapsed = (elapsed + elapsedHigh[i]! * 256 + elapsedLow[i]!) & 0xffff;
    return {
      game: games[g]!,
      call,
      elapsed,
      home: home[i] === 1,
      score: [us[i]!, them[i]!],
      toGoal: toGoal[i]!,
      toGo: toGo[i]!,
      result: results[result[i]!]!,
    };
  });
}

// --- What counts as similar ----------------------------------------------------------------------

/** Lowest and highest, both included. */
type Span = readonly [number, number];
export interface Match {
  since: number;
  margin: Span;
  elapsed: Span;
  /** Both missing on a try, which has its own spot. */
  toGoal?: Span;
  toGo?: Span;
}
/** One thing that can be loosened. */
export type Step = "spot" | "distance" | "seasons" | "score" | "time";

/** Fewer plays than this and the search widens. */
export const ENOUGH = 20;
export const FIRST = 1999;
/** Coaches began going for it more in 2018. */
export const BOLDER = 2018;
/** The extra point moved back to the 15 in 2015. Older tries were a different choice. */
export const LONG_KICK = 2015;

/** The order things are loosened in: the ones that change the decision least go first. */
export const STEPS: Record<"fourth" | "try", Step[]> = {
  fourth: ["spot", "distance", "seasons", "score", "time"],
  try: ["time", "score"],
};

const within = (x: number, [low, high]: Span) => x >= low && x <= high;
const spanOf = (x: number, spans: Span[]) => spans.find((s) => within(x, s))!;
const flip = ([low, high]: Span): Span => [-high || 0, -low || 0];

/** By how many scores it takes, since that's what changes the choice. */
function marginSpan(by: number, wide: boolean): Span {
  if (by === 0) return wide ? [-3, 3] : [0, 0];
  if (by < 0) return flip(marginSpan(-by, wide));
  return wide
    ? spanOf(by, [
        [1, 8],
        [9, 99],
      ])
    : spanOf(by, [
        [1, 3],
        [4, 8],
        [9, 16],
        [17, 99],
      ]);
}

const HALF = 1800;
const GAME = 3600;
const TIGHT: Span[] = [
  [0, HALF - 121],
  [HALF - 120, HALF - 1],
  [HALF, 2699],
  [2700, GAME - 301],
  [GAME - 300, GAME - 121],
  [GAME - 120, GAME - 1],
];
function timeSpan(elapsed: number, wide: boolean): Span {
  const tight = spanOf(elapsed, TIGHT);
  if (!wide) return tight;
  if (tight[0] === HALF - 120) return [HALF - 300, HALF - 1];
  return elapsed >= GAME - 300 ? [GAME - 300, GAME - 1] : [0, GAME - 301];
}

function distanceSpan(toGo: number, wide: boolean): Span {
  if (toGo <= 2) return [1 + Number(!wide && toGo === 2), wide ? toGo + 1 : toGo];
  if (toGo >= 10) return wide ? [8, 99] : [toGo <= 15 ? 10 : 13, toGo <= 15 ? 15 : 99];
  const by = (toGo <= 5 ? 1 : 2) + Number(wide);
  return [toGo - by, toGo + by];
}

function spotSpan(toGoal: number, wide: boolean): Span {
  const by = toGoal <= 10 ? (wide ? 5 : 2) : wide ? 10 : 5;
  return [Math.max(1, toGoal - by), Math.min(99, toGoal + by)];
}

/**
 * Whether coaches' choices are on record for this. Not for run or pass, or kickoffs, or overtime:
 * nearly every past overtime had other rules, so those coaches faced another choice.
 */
export const recorded = (s: Situation) => s.quarter < 5 && (s.moment === 4 || s.moment === "try");

export function matchFor(s: Situation, loosened: readonly Step[] = []): Match {
  const wide = (step: Step) => loosened.includes(step);
  const by = margin(s);
  const elapsed = timeSpan(played(s), wide("time"));
  if (s.moment === "try")
    return {
      since: LONG_KICK,
      // One point changes this choice, so it starts from the exact score.
      margin: wide("score") ? marginSpan(by, false) : [by, by],
      elapsed,
    };
  return {
    since: wide("seasons") ? FIRST : BOLDER,
    margin: marginSpan(by, wide("score")),
    elapsed,
    toGoal: spotSpan(s.yardsToGoal, wide("spot")),
    toGo: distanceSpan(s.yardsToGo, wide("distance")),
  };
}

export const find = (plays: Past[], m: Match): Past[] =>
  plays.filter(
    (p) =>
      p.game.season >= m.since &&
      within(p.score[0] - p.score[1], m.margin) &&
      within(p.elapsed, m.elapsed) &&
      (!m.toGoal || within(p.toGoal, m.toGoal)) &&
      (!m.toGo || within(p.toGo, m.toGo)),
  );

export interface Similar {
  plays: Past[];
  match: Match;
  /** What had to be loosened, in order. */
  loosened: Step[];
  /** Too few even after everything was loosened. */
  few: boolean;
}

/**
 * The plays like this one, closest first. Widens one step at a time until there are enough.
 * `older` is null until its file is here. "older" back means this search needs it.
 */
export function similar(s: Situation, plays: Past[], older: Past[] | null): Similar | "older" {
  const steps = STEPS[s.moment === "try" ? "try" : "fourth"];
  const loosened: Step[] = [];
  let match = matchFor(s);
  let tried = 0;
  for (;;) {
    const back = match.since < BOLDER && s.moment !== "try";
    if (back && !older) return "older";
    const found = find(back ? [...plays, ...older!] : plays, match);
    // On to the next step that changes anything. A tied score, say, stays tied on a try.
    const before = JSON.stringify(match);
    while (found.length < ENOUGH && tried < steps.length && JSON.stringify(match) === before) {
      const step = steps[tried++]!;
      match = matchFor(s, [...loosened, step]);
      if (JSON.stringify(match) !== before) loosened.push(step);
    }
    if (JSON.stringify(match) === before)
      return { plays: closest(s, found), match, loosened, few: found.length < ENOUGH };
  }
}

/** Closest situation first, newer seasons ahead on a near tie. */
function closest(s: Situation, plays: Past[]): Past[] {
  const [by, at] = [margin(s), played(s)];
  const spots = s.moment !== "try";
  const far = (p: Past) =>
    Math.abs(p.score[0] - p.score[1] - by) / 3 +
    Math.abs(p.elapsed - at) / 600 +
    (spots ? Math.abs(p.toGo - s.yardsToGo) / 2 + Math.abs(p.toGoal - s.yardsToGoal) / 5 : 0) -
    p.game.season / 10;
  return plays
    .map((p) => [far(p), p] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, p]) => p);
}

// --- What coaches chose and how it went ----------------------------------------------------------

export interface Tally {
  choice: Choice;
  n: number;
  /** Null for punts. */
  worked: number | null;
  /** First downs handed over by a penalty on a kick. */
  penalty: number;
  /** Punts blocked, or never kicked. */
  blocked: number;
  scoredOn: number;
}

/** Each choice that was made, most common first. */
export function tally(plays: Past[]): Tally[] {
  const all = new Map<Choice, Tally>();
  for (const { result: r } of plays) {
    const t = all.get(r.choice) ?? {
      choice: r.choice,
      n: 0,
      worked: r.choice === "punt" ? null : 0,
      penalty: 0,
      blocked: 0,
      scoredOn: 0,
    };
    all.set(r.choice, t);
    t.n++;
    if (r.success) t.worked!++;
    if (r.choice !== "go" && r.outcome === "first_down_penalty") t.penalty++;
    if (r.outcome === "blocked" || r.outcome === "no_kick") t.blocked++;
    if (r.scoredOn) t.scoredOn++;
  }
  return [...all.values()].sort((a, b) => b.n - a.n);
}

// --- In words ------------------------------------------------------------------------------------

const rate = (part: number, of: number) => {
  const p = (100 * part) / of;
  return `${p > 0 && p < 1 ? "<1" : p > 99 && p < 100 ? ">99" : Math.round(p)}%`;
};
/** A percentage of a handful of plays would look surer than it is. */
const WORTH_A_RATE = 10;
const rated = (part: number, of: number) => (of >= WORTH_A_RATE ? ` (${rate(part, of)})` : "");

const WENT: Record<Choice, string> = {
  go: "went for it",
  field_goal: "tried a field goal",
  punt: "punted",
  extra_point: "kicked the extra point",
  two_point: "went for two",
};

/** "Coaches mostly went for it: 41 of 64 (64%)." */
export function choseText(tallies: Tally[], total: number): string {
  const [top, next] = tallies;
  if (!top) return "";
  if (!next)
    return total === 1 ? `The coach ${WENT[top.choice]}.` : `Every coach ${WENT[top.choice]}.`;
  if (top.n === next.n && tallies.length === 2)
    return `Coaches split evenly: ${top.n} ${WENT[top.choice]} and ${next.n} ${WENT[next.choice]}.`;
  const often = top.n * 2 > total ? "mostly" : "most often";
  return `Coaches ${often} ${WENT[top.choice]}: ${top.n} of ${total}${rated(top.n, total)}.`;
}

export function workedText(t: Tally): string {
  if (t.worked === null) {
    const bad = [
      t.blocked && `${t.blocked} blocked or botched`,
      t.scoredOn && `${t.scoredOn} ended in points for the other team`,
    ].filter(Boolean);
    return bad.length ? bad.join(", ") : "None blocked, none returned for a score";
  }
  const did =
    t.choice === "go"
      ? "Got the first down or scored"
      : t.choice === "two_point"
        ? "Made it"
        : "Good";
  const flag = t.penalty
    ? `. ${t.penalty} more became ${t.penalty === 1 ? "a first down" : "first downs"} on a penalty`
    : "";
  return `${did} ${t.worked} of ${t.n}${rated(t.worked, t.n)}${flag}`;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function timeText([low, high]: Span): string {
  const words: Record<string, string> = {
    [`0-${HALF - 121}`]: "in the first half, before its last 2 minutes",
    [`${HALF - 120}-${HALF - 1}`]: "in the last 2 minutes of the first half",
    [`${HALF - 300}-${HALF - 1}`]: "in the last 5 minutes of the first half",
    [`${HALF}-2699`]: "in the 3rd quarter",
    [`2700-${GAME - 301}`]: "in the 4th quarter with over 5 minutes left",
    [`${GAME - 300}-${GAME - 121}`]: "with 2 to 5 minutes left in the game",
    [`${GAME - 120}-${GAME - 1}`]: "in the last 2 minutes of the game",
    [`${GAME - 300}-${GAME - 1}`]: "in the last 5 minutes of the game",
    [`0-${GAME - 301}`]: "any time before the last 5 minutes of the game",
  };
  return words[`${low}-${high}`]!;
}
function marginText([low, high]: Span): string {
  if (low === high) return low === 0 ? "tied" : `${low > 0 ? "up" : "down"} ${Math.abs(low)}`;
  if (low < 0 && high > 0) return `within ${high} points`;
  const [side, near, far] = low > 0 ? ["up", low, high] : ["down", -high, -low];
  return far === 99 ? `${side} ${near} or more` : `${side} ${near} to ${far}`;
}
const distanceText = ([low, high]: Span) =>
  high === 99 ? `${low} or more` : low === high ? `${low}` : `${low} to ${high}`;

/** What the plays counted have in common. */
export function matchText(m: Match): string {
  const what =
    m.toGoal && m.toGo
      ? `4th and ${distanceText(m.toGo)}, ${spot(m.toGoal[1])} to ${spot(m.toGoal[0])}`
      : "After a touchdown";
  return `${what}, ${marginText(m.margin)}, ${timeText(m.elapsed)}, ${m.since} to 2025.`;
}

/** What was loosened to find enough, or null. */
export function loosenedText({ loosened, match: m }: Pick<Similar, "loosened" | "match">) {
  if (!loosened.length) return null;
  const said: Record<Step, () => string> = {
    spot: () => "the yard line",
    distance: () => "the distance",
    seasons: () => `the seasons, back to ${m.since}`,
    score: () => "the score",
    time: () => "the time left",
  };
  const all = loosened.map((step) => said[step]());
  const list = all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0];
  return `Too few plays were a close match, so we loosened ${list}.`;
}

/** "4th and 2 at the opponent 38, down 3–6, 4:12 left in the 4th" */
export function pastText(p: Past): string {
  const [us, them] = p.score;
  const what = p.toGo
    ? `4th and ${p.toGo >= p.toGoal ? "goal" : p.toGo} at ${p.toGoal === 50 ? "" : "the "}${spot(p.toGoal)}`
    : "After a touchdown";
  const score = us === them ? `tied ${us}–${them}` : `${us > them ? "up" : "down"} ${us}–${them}`;
  const quarter = Math.floor(p.elapsed / 900);
  const left = clock(900 - (p.elapsed % 900));
  return `${what}, ${score}, ${left} left in ${quarter > 3 ? "overtime" : `the ${["1st", "2nd", "3rd", "4th"][quarter]}`}`;
}

/** "KC went for it and came up short" */
export function resultText({ game, home, result: r }: Past): string {
  const [us, them] = home ? [game.home, game.away] : [game.away, game.home];
  return `${us} ${happened(r)}${r.fake ? " on a fake kick" : ""}${r.scoredOn ? `, and ${them} scored on the play` : ""}`;
}
