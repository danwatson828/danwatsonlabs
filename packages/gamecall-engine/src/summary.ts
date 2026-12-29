/**
 * One fit's answer plus the refits' answers, turned into what the page shows. Options are always
 * compared within a refit, so an error both share cancels out.
 */
import { ACTIONS, type Action, type Answer, type Values } from "./fourth";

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
  /** The best other option: what `gap` is measured against. */
  versus: Action;
  gap: number;
  gapRange: Range | null;
  /** Can't be told apart from the best option (on the best option's row: from some other one). */
  tooClose: boolean;
}

export interface Summary {
  headline: string;
  detail: string;
  /** Best first. */
  rows: Row[];
  /** Options that can't be separated from the best one. */
  close: Action[];
}

/** Half a point of win probability: a smaller edge isn't worth calling one. */
export const FLOOR = 0.005;

/** Between the sorted values, as numpy's default does. */
export function quantile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = q * (sorted.length - 1);
  const low = Math.floor(at);
  const high = Math.min(low + 1, sorted.length - 1);
  return sorted[low]! + (at - low) * (sorted[high]! - sorted[low]!);
}

const range90 = (values: readonly number[]): Range => [
  quantile(values, 0.05),
  quantile(values, 0.95),
];

const PICK: Record<Action, string> = {
  run: "Run",
  pass: "Pass",
  kick_one: "Kick the extra point",
  go_two: "Go for two",
  deep: "Kick it deep",
  onside: "Try the onside kick",
  go: "Go for it",
  field_goal: "Kick the field goal",
  punt: "Punt",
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
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const points = (p: number) => {
  const text = (Math.abs(p) * 100).toFixed(1);
  return `${text} point${text === "1.0" ? "" : "s"}`;
};

const wins = (p: number) => points(p).replace("point", "win");

/**
 * A smooth curve through the refits' answers: a normal bump on each one, summed and scaled so the
 * peak is 1. `floor` is the narrowest bump, so near-identical answers still draw as a shape.
 */
export function density(values: readonly number[], xs: readonly number[], floor: number): number[] {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
  const width = Math.max(1.06 * sd * values.length ** -0.2, floor);
  const heights = xs.map((x) =>
    values.reduce((sum, v) => sum + Math.exp(-0.5 * ((x - v) / width) ** 2), 0),
  );
  const peak = Math.max(...heights, Number.MIN_VALUE);
  return heights.map((h) => h / peak);
}

export function summarize(main: Answer, draws: readonly Values[] | null, warned = false): Summary {
  const legal = ACTIONS.filter((a) => typeof main.values[a] === "number").sort(
    (a, b) => main.values[b]! - main.values[a]!,
  );
  const [best, second] = legal as [Action, Action];
  const rows = legal.map((action): Row => {
    const versus = action === best ? second : best;
    const gap = main.values[action]! - main.values[versus]!;
    const gapRange = draws && range90(draws.map((d) => d[action]! - d[versus]!));
    return {
      action,
      success: main.success[action] ?? null,
      usual: main.usual?.[action] ?? null,
      win: main.values[action]!,
      winRange: draws && range90(draws.map((d) => d[action]!)),
      wins: draws && draws.map((d) => d[action]!),
      versus,
      gap,
      gapRange,
      tooClose:
        gapRange !== null && (Math.abs(gap) < FLOOR || (gapRange[0] <= 0 && gapRange[1] >= 0)),
    };
  });
  const close = rows.slice(1).flatMap((r) => (r.tooClose ? [r.action] : []));
  rows[0]!.tooClose = close.length > 0;
  const behind = rows.slice(1).filter((r) => !r.tooClose);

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
        ? `Too close to separate: ${NOUN[best]} or ${NOUN[second]}.`
        : "Too close to separate: all three options.";
    detail = "The model can't tell which gives the better chance to win.";
  } else if (close.length) {
    headline = `Too close to separate: ${NOUN[best]} or ${NOUN[close[0]!]}.`;
    detail = `${capital(NOUN[behind[0]!.action])} wins about ${wins(behind[0]!.gap)} fewer in 100 games like this one.`;
  } else {
    headline = warned
      ? `The model leans toward ${NOUN[best]}, but don't rely on it here.`
      : `${PICK[best]}.`;
    detail = `In 100 games like this one, that's about ${wins(rows[0]!.gap)} more than ${NOUN[second]}.`;
  }
  return { headline, detail, rows, close };
}
