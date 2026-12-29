/**
 * One fit's answer plus the refits' answers, turned into what the page shows. Options are always
 * compared within a refit, so an error both share cancels out.
 */
import { ACTIONS, type Action, type Answer, type Values } from "./fourth";

export type Range = [low: number, high: number];

export interface Row {
  action: Action;
  success: number | null;
  win: number;
  winRange: Range | null;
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
  go: "Go for it",
  field_goal: "Kick the field goal",
  punt: "Punt",
};
const NOUN: Record<Action, string> = {
  go: "going for it",
  field_goal: "a field goal",
  punt: "a punt",
};
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const points = (p: number) => {
  const text = (Math.abs(p) * 100).toFixed(1);
  return `${text} point${text === "1.0" ? "" : "s"}`;
};

export function summarize(main: Answer, draws: readonly Values[] | null, warned = false): Summary {
  const legal = ACTIONS.filter((a) => main.values[a] !== null).sort(
    (a, b) => main.values[b]! - main.values[a]!,
  );
  const [best, second] = legal as [Action, Action];
  const rows = legal.map((action): Row => {
    const versus = action === best ? second : best;
    const gap = main.values[action]! - main.values[versus]!;
    const gapRange = draws && range90(draws.map((d) => d[action]! - d[versus]!));
    return {
      action,
      success: main.success[action],
      win: main.values[action]!,
      winRange: draws && range90(draws.map((d) => d[action]!)),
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
  const lead = `${points(rows[0]!.gap)} of win probability`;

  let headline: string;
  let detail: string;
  if (!draws) {
    headline = `${capital(NOUN[best])} is ahead by ${points(rows[0]!.gap)}.`;
    detail = "Still working out how sure that is.";
  } else if (close.length === legal.length - 1) {
    headline =
      legal.length === 2
        ? `Too close to separate: ${NOUN[best]} or ${NOUN[second]}.`
        : "Too close to separate: all three options.";
    detail = "The model can't tell which gives the better chance to win.";
  } else if (close.length) {
    headline = `Too close to separate: ${NOUN[best]} or ${NOUN[close[0]!]}.`;
    detail = `${capital(NOUN[behind[0]!.action])} trails by ${points(behind[0]!.gap)} of win probability.`;
  } else {
    headline = warned
      ? `The model leans toward ${NOUN[best]}, but don't rely on it here.`
      : `${PICK[best]}.`;
    detail = `The model puts it ${lead} ahead of ${NOUN[second]}.`;
  }
  return { headline, detail, rows, close };
}
