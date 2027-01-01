/** What the site says about the season being played: held back for its test, then added weekly. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SEASON } from "@dwl/gamecall-engine";

/** What the last regular-season week leads to, by the source's week numbers. */
const ROUNDS: Record<number, string> = {
  19: "the wild card round",
  20: "the divisional round",
  21: "the conference championships",
};

/** How far the newest season on the site runs. `week` is set only while a season is added weekly. */
export function soFar({ through, week }: { through: number; week?: number }): string {
  if (through < SEASON || !week)
    return `We're saving ${SEASON} for a one-time test of the model. It will be added after that.`;
  const reach = week > 21 ? "the Super Bowl" : (ROUNDS[week] ?? `week ${week}`);
  return `${through} runs through ${reach}. It's graded by models that stopped at ${through - 1}, so they never saw any of it.`;
}

interface Estimate {
  value: number;
  low: number;
  high: number;
}
/** docs/evals/nfl-2026-results.json, written once by pipelines/nfl/season_test.py. */
export interface SeasonTest {
  opened: string;
  season: number;
  winning: {
    first_downs: number;
    games: number;
    accuracy: {
      ours: number;
      theirs: number;
      gap: Estimate;
      verdict: { as_good: boolean; worse: boolean };
    };
    calibration: { error: number; by_luck: number; limit: number; verdict: string };
  };
  conversions: { tries: number; made: number; predicted: number; gap: Estimate; verdict: string };
  kicked_instead: { calls: number; said: number; won: number; gap: Estimate };
}

/** The test's results, or null before it has been run. */
export function seasonTest(): SeasonTest | null {
  try {
    const path = join(process.cwd(), `../../docs/evals/nfl-${SEASON}-results.json`);
    return JSON.parse(readFileSync(path, "utf8")) as SeasonTest;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

const one = (x: number) => Math.abs(x).toFixed(1);
const signed = (x: number, digits = 1) => `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(digits)}`;
const range = ({ low, high }: Estimate, digits = 1) =>
  `90% range ${signed(low, digits)} to ${signed(high, digits)}`;

/**
 * Each result in words. Every ending was written before the season was opened, so the wording can't
 * lean on the answer. The rules are in docs/evals/nfl-2026-plan.md.
 */
export function readings(t: SeasonTest): { title: string; answer: string; detail: string }[] {
  const { accuracy, calibration } = t.winning;
  const { as_good, worse } = accuracy.verdict;
  const { conversions: went, kicked_instead: kicked } = t;
  return [
    {
      title: "As accurate as nflfastR's model?",
      answer: as_good
        ? worse
          ? "Slightly worse, by too little to matter"
          : "As good"
        : worse
          ? "Worse"
          : "Can't tell",
      detail: `Our error was ${accuracy.ours.toFixed(4)} and theirs ${accuracy.theirs.toFixed(4)}, where lower is better (gap ${signed(accuracy.gap.value, 4)}, ${range(accuracy.gap, 4)}).`,
    },
    {
      title: "Are the chances right?",
      answer: calibration.verdict === "a problem" ? "There's a problem" : "No problem found",
      detail: `They were off by ${one(calibration.error)} points on average. Luck alone gives about ${one(calibration.by_luck)}, and the limit was ${one(calibration.limit)}.`,
    },
    {
      title: "Do teams still convert more than it expects?",
      answer: { "still open": "Yes", closed: "No sign of it" }[went.verdict] ?? "Can't tell",
      detail: `Teams converted ${one(went.made)}% of ${went.tries.toLocaleString("en-US")} fourth downs. The model expected ${one(went.predicted)}% (gap ${signed(went.gap.value)} points, ${range(went.gap)}).`,
    },
    {
      title: "Did kicking do better than it expects?",
      answer: "No verdict: one season is too few",
      detail: `On ${kicked.calls.toLocaleString("en-US")} kicks where the model preferred going, teams won ${one(kicked.won)}% of the time. It expected ${one(kicked.said)}% (gap ${signed(kicked.gap.value)} points, ${range(kicked.gap)}).`,
    },
  ];
}
