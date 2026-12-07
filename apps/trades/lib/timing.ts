import "server-only";
import { addDays, daysBetween, KEY_DATES_2026_27, seasonPhase, type KeyDate } from "@dwl/cba-rules";
import { simulateRest } from "@dwl/player-model/season";
import {
  BACKTEST,
  FIXTURES,
  FORECAST_SEED,
  MODEL,
  SEASON,
  TEAMS_NOW,
  forecastOf,
} from "@/lib/season";
import { DATA_TODAY } from "@/lib/today";

/**
 * Timing (docs/evals/season-sim-v1.md, "Timing"): what the same move is worth on different dates,
 * and how much the forecast will know by then. A move helps only the games after it, so every
 * week of waiting costs something; the forecast gets surer, so waiting also buys information.
 */

/** The first day with no results in the data: "today" for every server-rendered number. */
export const TODAY = DATA_TODAY;
export const PHASE = seasonPhase(KEY_DATES_2026_27, TODAY);
export const DATES = KEY_DATES_2026_27;
export const dateOf = (id: string) => DATES.find((d) => d.id === id)!;

const RUNS = 2000;

/** League-average games a team has played by the start of `date`. */
export function gamesBy(date: string) {
  const before = FIXTURES.filter(([d]) => d < date).length;
  return Math.min(82, ((SEASON.played + before) * 2) / 30);
}

/** The replay's forecast miss and 80% width at `games` in, read off the checkpoints. */
export function certaintyAt(games: number) {
  const rows = BACKTEST;
  const hi = rows.findIndex((r) => r.at >= games);
  if (hi <= 0) return { miss: rows[0]!.model, width: rows[0]!.width };
  const a = rows[hi - 1]!;
  const b = rows[hi]!;
  const t = (games - a.at) / (b.at - a.at);
  return { miss: a.model + t * (b.model - a.model), width: a.width + t * (b.width - a.width) };
}

/** Points a move could be made, from today through the deadline. */
export const MOVE_POINTS: { label: string; date: string }[] = [
  { label: "Today", date: TODAY },
  { label: "Dec 15", date: dateOf("dec15").date },
  { label: "Jan 15", date: dateOf("jan15").date },
  { label: "Deadline", date: addDays(dateOf("deadline").date, 1) },
].filter((p, i, all) => p.date >= TODAY && (i === 0 || p.date > all[0]!.date));

let base: ReturnType<typeof simulateRest> | undefined;
const baseline = () =>
  (base ??= simulateRest(TEAMS_NOW, FIXTURES, MODEL, { runs: RUNS, seed: FORECAST_SEED }));

const MEMO = new Map<string, ReturnType<typeof build>>();
/** What one point of strength is worth to `code`, depending on when it arrives. */
export function timingOf(code: string) {
  if (!MEMO.has(code)) MEMO.set(code, build(code));
  return MEMO.get(code)!;
}

function build(code: string) {
  const b = baseline().teams.find((t) => t.code === code)!;
  const rows = MOVE_POINTS.map((p) => {
    const s = simulateRest(TEAMS_NOW, FIXTURES, MODEL, {
      runs: RUNS,
      seed: FORECAST_SEED,
      shift: { [code]: { mean: 1, sd: 0 } },
      shiftFrom: p.date,
    }).teams.find((t) => t.code === code)!;
    const gamesAfter = FIXTURES.filter(
      ([d, h, a]) => d >= p.date && (h === code || a === code),
    ).length;
    const certainty = certaintyAt(gamesBy(p.date));
    return {
      ...p,
      gamesAfter,
      wins: s.mean - b.mean,
      playoff: s.playoff - b.playoff,
      postseason: s.playoff + s.playIn - b.playoff - b.playIn,
      miss: certainty.miss,
      width: certainty.width,
    };
  });
  const first = rows[0]!;
  const last = rows.at(-1)!;
  const weeks = (Date.parse(last.date) - Date.parse(first.date)) / (7 * 86_400_000);
  return {
    rows,
    /** Wins a +1 move loses per week of waiting, now to the deadline. */
    perWeek: weeks > 0 ? (first.wins - last.wins) / weeks : 0,
  };
}

/** One line on what the phase of the season means for a team in its position. */
export function strategyOf(code: string) {
  const f = forecastOf(code)!;
  const t = timingOf(code);
  const now = t.rows[0]!;
  const dl = t.rows.at(-1)!;
  const post = f.playoff + f.playIn;
  const days = PHASE.daysToDeadline;
  const stance =
    f.playoff >= 0.85
      ? "contender"
      : post >= 0.15
        ? "bubble"
        : ("seller" as "contender" | "bubble" | "seller");
  const window =
    PHASE.phase === "early"
      ? `The trade market opens Dec 15 (${PHASE.daysToNext} days), when this summer's signings become tradable.`
      : PHASE.phase === "trade"
        ? `${days} days to the deadline.`
        : PHASE.phase === "stretch"
          ? "The deadline has passed: rosters change only through free agents and buyouts (until Mar 1)."
          : "";
  const play =
    stance === "contender"
      ? `As a contender, the question is the playoffs, not the seed: a +1 point upgrade today adds ${now.wins.toFixed(1)} wins but moves top-6 odds only ${(100 * now.playoff).toFixed(0)} points. Upgrade for the playoff rotation, and keep the Mar 1 buyout market in view.`
      : stance === "bubble"
        ? `On the bubble, timing matters most: a +1 point upgrade is worth ${now.wins.toFixed(1)} wins today and ${dl.wins.toFixed(1)} at the deadline, about ${t.perWeek.toFixed(2)} a week of waiting. Waiting buys information: the forecast's miss shrinks from ±${now.miss.toFixed(1)} to ±${dl.miss.toFixed(1)} wins by then.`
        : `With ${(100 * post).toFixed(0)}% odds of the play-in, the value is in the future: contracts that expire or peak now return the most before the deadline, and after it they can't be moved.`;
  return { stance, window, play };
}

/** League-average games played so far. */
export const GAMES_NOW = gamesBy(TODAY);

/** Key dates still ahead, each with days away. */
export const AHEAD: (KeyDate & { days: number })[] = DATES.filter(
  (d) => (d.end ?? d.date) >= TODAY,
).map((d) => ({ ...d, days: Math.max(0, daysBetween(TODAY, d.date)) }));
