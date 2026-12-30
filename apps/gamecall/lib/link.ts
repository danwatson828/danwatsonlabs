/**
 * A shared link holds everything the reader set, plus the version that answered it:
 *
 *   /call?away=BUF-2026-20-3&home=KC-2026-20-3&ball=home&down=4&togo=2&spot=42&q=4&clock=8-30
 *        &half=home&site=home&roof=outdoors&line=usual&v=1_ab12cd_2.5_46
 *
 * Overtime is q=ot, with drive=first or drive=later. A team is its code, season, score and timeouts. The answer itself is never in the link: anyone
 * could edit it, so it's always worked out again (docs/adr/020).
 */
import {
  ANSWERS,
  DEFAULT,
  line,
  type Moment,
  type Roof,
  type Side,
  type Situation,
} from "@dwl/gamecall-engine";
import { league } from "./league";

const MODELS = process.env.MODELS_VERSION ?? "dev";

/**
 * What an answer depends on besides the situation: the code, the models, and the spread and total
 * these two teams get. So a link goes out of date only when its own answer could have changed.
 */
export function version(s: Situation): string {
  const { spread, total } = line(s, league);
  return [ANSWERS, MODELS, spread, total].join("_");
}

export function toLink(s: Situation): string {
  const side = (x: Side) =>
    [s.team[x].code, s.team[x].year, s.score[x], s.timeouts[x]].map(String).join("-");
  const parts = {
    away: side("away"),
    home: side("home"),
    ball: s.ball,
    down: s.moment,
    togo: s.yardsToGo,
    spot: s.yardsToGoal,
    q: s.quarter === 5 ? "ot" : s.quarter,
    ...(s.quarter === 5 ? { drive: s.firstDrive ? "first" : "later" } : {}),
    clock: `${s.minutes}-${s.seconds}`,
    half: s.secondHalfKick,
    site: s.neutral ? "neutral" : "home",
    roof: s.roof,
    line: s.spread ?? "usual",
    v: version(s),
  };
  return `/call?${Object.entries(parts)
    .map(([key, value]) => `${key}=${value}`)
    .join("&")}`;
}

export interface Opened {
  situation: Situation;
  /** Something to tell the reader about the link. */
  note: string | null;
  /** The link couldn't be read, so this is the usual starting board. */
  broken: boolean;
}

export const BROKEN: Opened = {
  situation: DEFAULT,
  note: "That link is damaged or incomplete, so here's a fresh board. Ask for the link again, or set the situation yourself.",
  broken: true,
};
export const UPDATED =
  "The model has been updated since this link was made. This is its answer today, so it may differ from the one your friend saw.";

/**
 * Reads a link. A value the page has no way to show makes the whole link broken: filling a gap with
 * a guess would show a different situation as if it were the friend's. A situation that reads fine
 * but can't happen is opened as it is, and the page says why it can't.
 */
export function readLink(query: URLSearchParams): Opened {
  const get = (key: string) => query.get(key) ?? "";
  let ok = true;
  const oneOf = <T extends string | number>(key: string, allowed: readonly T[]): T => {
    const found = allowed.find((x) => String(x) === get(key));
    if (found === undefined) ok = false;
    return found ?? allowed[0]!;
  };
  const number = (text: string | undefined, low: number, high: number): number => {
    const n = /^\d{1,4}$/.test(text ?? "") ? Number(text) : NaN;
    if (!(n >= low && n <= high)) ok = false;
    return n;
  };
  const side = (key: Side) => {
    const [code = "", year, score, timeouts, ...rest] = get(key).split("-");
    const known = Object.hasOwn(league.seasons, year ?? "") && league.seasons[year!]!.teams;
    if (rest.length || !known || !known.some((t) => t.code === code)) ok = false;
    return {
      team: { code, year: Number(year) },
      score: number(score, 0, 99),
      timeouts: number(timeouts, 0, 3),
    };
  };
  const [home, away] = [side("home"), side("away")];
  const [minutes, seconds, ...rest] = get("clock").split("-");
  const usual = get("line") === "usual";
  const spread = /^-?\d{1,2}(\.\d{1,2})?$/.test(get("line")) ? Number(get("line")) : NaN;
  if (rest.length || (!usual && !(Math.abs(spread) <= 30))) ok = false;

  const overtime = get("q") === "ot";
  const situation: Situation = {
    moment: oneOf<Moment>("down", [1, 2, 3, 4, "try", "kickoff"]),
    team: { home: home.team, away: away.team },
    score: { home: home.score, away: away.score },
    timeouts: { home: home.timeouts, away: away.timeouts },
    ball: oneOf<Side>("ball", ["home", "away"]),
    quarter: overtime ? 5 : oneOf("q", [1, 2, 3, 4] as const),
    firstDrive: !overtime || oneOf("drive", ["first", "later"]) === "first",
    minutes: number(minutes, 0, 15),
    seconds: number(seconds, 0, 59),
    yardsToGoal: number(get("spot"), 1, 99),
    yardsToGo: number(get("togo"), 1, 99),
    secondHalfKick: oneOf<Side>("half", ["home", "away"]),
    neutral: oneOf("site", ["home", "neutral"]) === "neutral",
    roof: oneOf<Roof>("roof", ["outdoors", "dome", "open", "closed"]),
    spread: usual ? null : spread || 0,
  };
  // A team against itself in one season has no line, and the page can't label the two sides.
  if (home.team.code === away.team.code && home.team.year === away.team.year) ok = false;
  if (!ok) return BROKEN;
  const made = query.get("v");
  return { situation, note: made && made !== version(situation) ? UPDATED : null, broken: false };
}
