import { MIDSEASON_SHARE, MIDSEASON_SHARE_SE } from "@dwl/player-model/fit";
import { expect, it } from "vitest";
import check from "../../../data/nba/trade_check.json";
import { PER_GS } from "./season";
import { SEASON_INPUTS } from "./season-inputs";

/** Points a game per point of Game Score, holding margin before and last season fixed. */
function slope(rows: number[][]): number {
  // Within-season sums of squares and products for [before, last, change, after].
  const s = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (const r of rows) {
    const mean = r.slice(4, 8);
    let k = 8;
    for (let i = 0; i < 4; i++)
      for (let j = i; j < 4; j++) {
        const v = r[k++]! - (mean[i]! * mean[j]!) / r[1]!;
        s[i]![j]! += v;
        if (i !== j) s[j]![i]! += v;
      }
  }
  // Gaussian elimination on the 3 × 4 normal equations.
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) {
      const f = s[j]![i]! / s[i]![i]!;
      for (let c = i; c < 4; c++) s[j]![c]! -= f * s[i]![c]!;
    }
  return s[2]![3]! / s[2]![2]!;
}

it("a midseason roster change delivers about 60% of its value on paper", () => {
  expect(check.all.reduce((n, r) => n + r[2]!, 0)).toBe(434);
  expect(slope(check.all)).toBeCloseTo(0.16, 2);
  expect(slope(check.all) / PER_GS).toBeCloseTo(MIDSEASON_SHARE, 1);
  // Counting only players who'd been playing when the moves happened.
  expect(Math.abs(slope(check.active) / PER_GS - MIDSEASON_SHARE)).toBeLessThan(MIDSEASON_SHARE_SE);
});

it("the trade lab uses that share once games are played, and full value before", () => {
  expect(SEASON_INPUTS.tradePerGs / SEASON_INPUTS.perGs).toBeCloseTo(
    SEASON_INPUTS.played.length ? MIDSEASON_SHARE : 1,
    6,
  );
});
