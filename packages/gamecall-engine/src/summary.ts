/**
 * One fit's answer plus the refits' answers, turned into what the page shows. Options are always
 * compared within a refit, so an error both share cancels out.
 */
import { ACTIONS, type Action, type Answer, type Fourth, type Values } from "./fourth";
import { warningFor, ONE_SCORE } from "./warning";

export type Range = [low: number, high: number];

export interface Row {
  action: Action;
  success: number | null;
  /** How often teams make this call here, where that's known. */
  usual: number | null;
  win: number;
  winRange: Range | null;
  /** The chance of winning in every refit, for drawing. */
  wins: number[] | null;
  /** How far `winRange` reaches past the refits' own range, on each side. */
  margin: number;
  /** The best other option: what `gap` is measured against. */
  versus: Action;
  gap: number;
  gapRange: Range | null;
  /** Can't be told apart from the best option (on the best option's row: from some other one). */
  tooClose: boolean;
  /** In how many refits this option came out best. Shown, but never sets the label. */
  best: number | null;
}

export interface Summary {
  /** Null while the ranges load, for plays whose ranges weren't tested, and where there's a warning. */
  label: "clear" | "close" | null;
  /**
   * Whether to look for what would flip the call: only a clear one has a tipping point worth
   * showing. While the ranges load, true if it could still turn out clear.
   */
  canFlip: boolean;
  headline: string;
  detail: string;
  /** Best first. */
  rows: Row[];
  /** Options that can't be separated from the best one. */
  close: Action[];
}

/**
 * Goes up by one when the code would answer the same situation differently: a rule, a margin or a
 * label. Shared links carry it (docs/adr/020). answers.test.ts fails when it should have changed.
 */
export const ANSWERS = 4;

/** Half a point of win probability: a smaller edge isn't worth calling one. */
export const FLOOR = 0.005;

const SHARE = 0.9;

/**
 * Ranges that all hold together 90% of the time (methodology, "Clear and close"). `gaps` is one
 * list of refits per gap, in the same order. The same as `joint` in pipelines/nfl/ranges.py.
 *
 * Refits are counted in from each end. With n of them, the k-th from an end has k/(n+1) of the
 * chance beyond it. Every range is cut at the same k: the largest that still keeps 90% of refits
 * inside all the ranges at once. For one gap that's 5% on each side.
 */
export function jointRanges(gaps: readonly (readonly number[])[]): Range[] {
  const n = gaps[0]!.length;
  const sorted = gaps.map((g) => [...g].sort((a, b) => a - b));
  // How far in from the nearer end each refit is, in the gap where it's farthest out.
  const depths = gaps[0]!.map((_, i) =>
    Math.min(
      ...gaps.map((g, j) => {
        const first = sorted[j]!.findIndex((v) => v >= g[i]!) + 1;
        const last = sorted[j]!.findLastIndex((v) => v <= g[i]!) + 1;
        return Math.min(last, n + 1 - first, (n + 1) / 2);
      }),
    ),
  );
  const inside = (k: number) => (depths.filter((d) => d > k).length + 1) / (n + 1);
  let k = 1;
  while (k + 1 <= (n + 1) / 2 && inside(k + 1) >= SHARE) k++;
  if (inside(k) > SHARE) k += (inside(k) - SHARE) / (inside(k) - inside(k + 1));
  const cut = Math.floor(k);
  return sorted.map((v) => {
    const from = (end: (i: number) => number) =>
      end(cut - 1) + (k - cut) * (end(Math.min(cut, n - 1)) - end(cut - 1));
    return [from((i) => v[i]!), from((i) => v[n - 1 - i]!)];
  });
}

/** Points of win probability added to each side of a range, for mistakes every refit shares. */
export interface Margin {
  win: number;
  gap: number;
}

/**
 * From `MARGIN` in pipelines/nfl/ranges.py (docs/evals/nfl-range-coverage-v0.md), and for overtime
 * in overtime_ranges.py (docs/evals/nfl-overtime-v0.md).
 */
export function marginFor(
  s: Pick<Fourth, "moment" | "quarter" | "secondsLeft" | "scoreDiff" | "possession">,
): Margin {
  if (s.quarter === 5) {
    if (s.moment === "try" || s.scoreDiff <= -6) return { win: 18.5, gap: 18.6 };
    return s.possession === 3 ? { win: 2.6, gap: 3.7 } : { win: 2.8, gap: 4.5 };
  }
  if (s.quarter < 4) return { win: 1.3, gap: 0.5 };
  return s.secondsLeft <= 300 && Math.abs(s.scoreDiff) <= ONE_SCORE
    ? { win: 5.9, gap: 6.7 }
    : { win: 1.5, gap: 1.2 };
}

/** 1 for an even game, 0 for a decided one. */
const undecided = (win: number) => 2 * Math.sqrt(Math.max(win * (1 - win), 1e-9));

const widen = ([low, high]: Range, by: number): Range => [low - by, high + by];

/** The plays the ranges were tested on. */
const TESTED: readonly Action[] = ["go", "field_goal", "punt", "kick_one", "go_two"];

const range90 = (values: readonly number[]): Range => jointRanges([values])[0]!;

const DO: Record<Action, string> = {
  run: "run",
  pass: "pass",
  kick_one: "kick the extra point",
  go_two: "go for two",
  deep: "kick it deep",
  onside: "try the onside kick",
  go: "go for it",
  field_goal: "kick the field goal",
  punt: "punt",
};
const NOUN: Record<Action, string> = {
  run: "a run",
  pass: "a pass",
  kick_one: "the extra point",
  go_two: "going for two",
  deep: "kicking deep",
  onside: "an onside kick",
  go: "going for it",
  field_goal: "a field goal",
  punt: "a punt",
};
const OUT: Record<Action, string> = {
  run: "A run",
  pass: "A pass",
  kick_one: "The extra point",
  go_two: "Going for two",
  deep: "Kicking deep",
  onside: "An onside kick",
  go: "Going for it",
  field_goal: "The field goal",
  punt: "Punting",
};
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const points = (p: number) => {
  const text = (Math.abs(p) * 100).toFixed(1);
  return `${text} point${text === "1.0" ? "" : "s"}`;
};

const wins = (p: number) => points(p).replace("point", "win");

/**
 * A smooth curve through the refits' answers: a normal bump on each one, summed and scaled so the
 * peak is 1. `floor` is the narrowest bump, so near-identical answers still draw as a shape.
 * `margin` spreads the bumps by the model error a 90% range allows for.
 */
export function density(
  values: readonly number[],
  xs: readonly number[],
  floor: number,
  margin = 0,
): number[] {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
  // 90% of a normal curve is within 1.645 of its standard deviations.
  const width = Math.max(Math.hypot(1.06 * sd * values.length ** -0.2, margin / 1.645), floor);
  const heights = xs.map((x) =>
    values.reduce((sum, v) => sum + Math.exp(-0.5 * ((x - v) / width) ** 2), 0),
  );
  const peak = Math.max(...heights, Number.MIN_VALUE);
  return heights.map((h) => h / peak);
}

/** What the page says about a state. Shared links' preview cards say the same thing. */
export function conclude(s: Fourth, main: Answer, draws: readonly Values[] | null) {
  const warning = warningFor(s);
  return { warning, summary: summarize(main, draws, marginFor(s), warning !== null) };
}

export function summarize(
  main: Answer,
  draws: readonly Values[] | null,
  margin: Margin,
  warned = false,
): Summary {
  const legal = ACTIONS.filter((a) => typeof main.values[a] === "number").sort(
    (a, b) => main.values[b]! - main.values[a]!,
  );
  const [best, second] = legal as [Action, Action];
  const rivals = legal.slice(1);
  const gapMargin = (margin.gap / 100) * Math.max(...legal.map((a) => undecided(main.values[a]!)));
  const joint =
    draws &&
    jointRanges(rivals.map((a) => draws.map((d) => d[a]! - d[best]!))).map((r) =>
      widen(r, gapMargin),
    );
  const rows = legal.map((action, place): Row => {
    const versus = action === best ? second : best;
    const gap = main.values[action]! - main.values[versus]!;
    const behind = joint && joint[Math.max(place - 1, 0)]!;
    const winMargin = (margin.win / 100) * undecided(main.values[action]!);
    const reach = draws && widen(range90(draws.map((d) => d[action]!)), winMargin);
    const gapRange: Range | null = behind && (place ? behind : [-behind[1], -behind[0]]);
    return {
      action,
      success: main.success[action] ?? null,
      usual: main.usual?.[action] ?? null,
      win: main.values[action]!,
      winRange: reach && [Math.max(0, reach[0]), Math.min(1, reach[1])],
      wins: draws && draws.map((d) => d[action]!),
      margin: winMargin,
      versus,
      gap,
      gapRange,
      tooClose:
        gapRange !== null && (Math.abs(gap) < FLOOR || (gapRange[0] <= 0 && gapRange[1] >= 0)),
      best: draws && draws.filter((d) => legal.every((a) => d[a]! <= d[action]!)).length,
    };
  });
  const close = rows.slice(1).flatMap((r) => (r.tooClose ? [r.action] : []));
  rows[0]!.tooClose = close.length > 0;
  const behind = rows.slice(1).filter((r) => !r.tooClose);

  const untested = !TESTED.includes(best);
  const label = !draws || untested || warned ? null : close.length ? "close" : "clear";
  const near = label ? "Close call: " : "Too close to separate: ";
  const say = (a: Action) => (label ? DO : NOUN)[a];

  let headline: string;
  let detail: string;
  if (!draws) {
    headline = `${capital(NOUN[best])} is ahead by ${points(rows[0]!.gap)}.`;
    detail = "Still working out how sure that is.";
  } else if (rows[0]!.usual !== null) {
    // What teams do, not what to do: the play depends on a defense the data can't see.
    const passes = rows.find((r) => r.action === "pass")!.usual!;
    headline = `Teams ${passes >= 0.5 ? "pass" : "run"} ${Math.round(100 * Math.max(passes, 1 - passes))}% of the time here.`;
    const other = rows.find((r) => r.usual !== null && r !== rows[0])!;
    detail = close.includes(other.action)
      ? "Runs and passes have worked out about the same."
      : `${best === "pass" ? "Passes" : "Runs"} have worked out better: about ${wins(other.gap)} more in 100 games like this one.`;
  } else if (close.length === legal.length - 1) {
    headline =
      legal.length === 2
        ? `${near}${say(best)} or ${say(second)}.`
        : `${label ? "Too close to call" : "Too close to separate"}: all three options.`;
    detail = "The model can't tell which gives the better chance to win.";
  } else if (close.length) {
    headline = `${near}${say(best)} or ${say(close[0]!)}.`;
    detail = `${OUT[behind[0]!.action]} is out. It wins about ${points(behind[0]!.gap).replace("point", "fewer game")} in 100 like this one.`;
  } else {
    headline = warned
      ? `The model leans toward ${NOUN[best]}, but don't rely on it here.`
      : label
        ? `Clear call: ${DO[best]}.`
        : `${capital(DO[best])}.`;
    detail = `In 100 games like this one, that's about ${wins(rows[0]!.gap)} more than ${NOUN[second]}.`;
  }
  const canFlip = !untested && !warned && close.length === 0;
  return { label, canFlip, headline, detail, rows, close };
}
