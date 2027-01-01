import { describe, expect, it } from "vitest";
import { readings, soFar, type SeasonTest } from "./season";

describe("the season being played", () => {
  it("is held back until its test, then says how far it runs", () => {
    expect(soFar({ through: 2025 })).toContain("saving 2026");
    expect(soFar({ through: 2026, week: 18 })).toContain("2026 runs through week 18.");
    expect(soFar({ through: 2026, week: 19 })).toContain("the wild card round");
    expect(soFar({ through: 2026, week: 22 })).toContain("the Super Bowl");
  });

  const result = (
    as_good: boolean,
    worse: boolean,
    verdict: string,
    error: string,
  ): SeasonTest => ({
    opened: "2027-01-12",
    season: 2026,
    winning: {
      first_downs: 14000,
      games: 272,
      accuracy: {
        ours: 0.47,
        theirs: 0.469,
        gap: { value: 0.001, low: -0.001, high: 0.0029 },
        verdict: { as_good, worse },
      },
      calibration: { error: 2, by_luck: 1.9, limit: 3.1, verdict: error },
    },
    conversions: {
      tries: 900,
      made: 57,
      predicted: 55,
      gap: { value: 2, low: -0.5, high: 4.5 },
      verdict,
    },
    kicked_instead: { calls: 1000, said: 41, won: 42, gap: { value: 1, low: -1, high: 3 } },
  });

  it("reports the test's own verdicts, good or bad", () => {
    const answers = (...args: Parameters<typeof result>) =>
      readings(result(...args)).map((r) => r.answer);
    expect(answers(true, false, "closed", "no problem found").slice(0, 3)).toEqual([
      "As good",
      "No problem found",
      "No sign of it",
    ]);
    expect(answers(false, true, "still open", "a problem").slice(0, 3)).toEqual([
      "Worse",
      "There's a problem",
      "Yes",
    ]);
    expect(answers(false, false, "can't tell", "a problem")[0]).toBe("Can't tell");
    expect(answers(false, false, "can't tell", "a problem")[2]).toBe("Can't tell");
    expect(answers(true, true, "closed", "a problem")[0]).toContain("too little to matter");
  });
});
