/**
 * What the model page says, worked out from the committed results in docs/evals. Nothing here is a
 * typed-in result: only the targets are, and they come from docs/prd/nfl-decisions.md.
 */
import coachChecks from "../../../docs/evals/nfl-coach-checks.json";
import coachGrades from "../../../docs/evals/nfl-coach-grades.json";
import pastGames from "../../../docs/evals/nfl-past-games.json";
import plan from "../../../docs/evals/nfl-2026-plan.json";
import ranges from "../../../docs/evals/nfl-range-coverage.json";
import recheck from "../../../docs/evals/nfl-range-recheck.json";
import scores from "../../../docs/evals/nfl-scores.json";

export { plan, ranges, recheck, scores };

/** The success measures set before the model was built. */
export const TARGETS = { calibration: 1.5, ranges: 0.88, agreement: 90 };

export interface Group {
  said: number;
  won: number;
  plays: number;
}

/** Every regulation play from 1999 on, in ten groups by the chance shown before it. */
export function calibration(gaps: { group: string; calibration: number[][] }[] = pastGames.gaps) {
  const whole = gaps.filter((g) => g.group === "kickoffs" || /^down \d$/.test(g.group));
  return whole[0]!.calibration.map((_, i): Group => {
    const rows = whole.map((g) => g.calibration[i] as [number, number, number]);
    const plays = rows.reduce((sum, r) => sum + r[2], 0);
    const mean = (at: 0 | 1) => rows.reduce((sum, r) => sum + r[at] * r[2], 0) / plays;
    return { said: mean(0), won: mean(1), plays };
  });
}

export const worstGap = (groups: Group[]) =>
  Math.max(...groups.map((g) => Math.abs(g.won - g.said)));

export type Verdict = "Met" | "Missed" | "Not measured";
const met = (ok: boolean): Verdict => (ok ? "Met" : "Missed");

export const verdicts = {
  /** No worse than nflfastR beyond sampling error: the range has to reach zero. */
  accuracy: met(scores.test_2024_25.behind_vegas_wp.low <= 0),
  calibration: met(scores.test_2024_25.calibration.value < TARGETS.calibration),
  /** The second test: new situations, new simulated seasons, and the late-game fix. */
  ranges: met(recheck.passes),
  agreement: met(scores.agreement_2022_23.clear.same.value >= TARGETS.agreement),
};

/** Teams that kicked when the model preferred going, before 2024: points won beyond its estimate. */
export const passedUp = (() => {
  const row = coachGrades.go_check.find((g) => g.group === "kicked, and it preferred going")!;
  const [more, low, high] = row.won as [number, number, number];
  return { plays: row.n, more, low, high };
})();

/** What coach scores lean on, and how attempts in unusual spots flatter going for it. */
export const coaching = {
  repeats: coachChecks.what_repeats.repeats,
  holdsAt: coachChecks.ranking.off["1.1"],
  breaksAt: coachChecks.ranking.off["2.0"],
  unusual: coachChecks.picked_spots.unusual,
};

/** What a change in error means in words. Lower error is better. */
export const reading = ({ low, high }: { low: number; high: number }) =>
  low > 0 ? "Worse" : high < 0 ? "Better" : "No clear gain";
