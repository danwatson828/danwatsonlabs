import { beforeAll, describe, expect, it } from "vitest";
import { conclude, engine, problems, toFourth, type Values } from "@dwl/gamecall-engine";
import { allFits } from "../../../packages/gamecall-engine/src/files";
import { league } from "./league";
import {
  cellOf,
  sureText,
  jobs,
  keyOf,
  MARGINS,
  mostFrom,
  situationOf,
  SPOTS,
  TIMES,
  TRIES,
  tryOf,
  work,
  yardsText,
  type Cell,
  type Setup,
} from "./sheet";

const setup: Setup = {
  us: { code: "BUF", year: 2026 },
  them: { code: "KC", year: 2026 },
  site: "away",
  time: "first",
};
let main: ReturnType<typeof engine>;
let draws: ReturnType<typeof engine>[];
beforeAll(async () => {
  const fits = await allFits();
  main = engine(fits.shipped);
  draws = fits.draws.map(engine);
});

it("asks only for situations that can happen, at every time on the card", () => {
  for (const { id } of TIMES)
    for (const job of jobs())
      for (const yardsToGo of job.kind === "try" ? [2] : [1, mostFrom(job.spot)]) {
        const at = job.kind === "try" ? "try" : { yardsToGoal: job.spot, yardsToGo };
        expect(problems(situationOf({ ...setup, time: id }, job.margin, at, league))).toEqual([]);
      }
  expect(new Set(jobs().map(keyOf)).size).toBe(SPOTS.length * MARGINS.length + TRIES.length);
});

describe("a cell", () => {
  it("says what the call page says", () => {
    // Every distance at midfield, and both sides of each edge elsewhere: all of it is too slow in CI.
    for (const [spot, time] of [
      [50, "first"],
      [5, "five"],
      [35, "first"],
      [75, "five"],
      [90, "first"],
    ] as const) {
      const on = { ...setup, time };
      const cell = work({ kind: "spot", margin: 0, spot }, on, league, main, draws) as Cell;
      const most = mostFrom(spot);
      const { go, clear } = cell;
      const distances = Array.from({ length: most }, (_, i) => i + 1).filter(
        (n) => spot === 50 || [1, clear!, clear! + 1, go, go + 1, most].includes(n),
      );
      for (const yardsToGo of distances) {
        const s = toFourth(situationOf(on, 0, { yardsToGoal: spot, yardsToGo }, league), league);
        const { summary } = conclude(
          s,
          main(s),
          draws.map((d) => d(s).values),
        );
        const best = summary.rows[0]!;
        const says = best.action !== "go" ? "kick" : best.tooClose ? "lean" : "go";
        const card = yardsToGo <= clear! ? "go" : yardsToGo <= go ? "lean" : "kick";
        expect(`${spot} ${time} ${yardsToGo}: ${card}`).toBe(
          `${spot} ${time} ${yardsToGo}: ${says}`,
        );
      }
    }
  }, 120_000);

  it("finds the edges of clear and close on a made-up model", () => {
    // Going loses a point of win probability a yard and breaks even between 4 and 5.
    const values = (s: { yardsToGo: number }, by = 0): Values => ({
      go: 0.5 + 0.045 - s.yardsToGo / 100 + by,
      punt: 0.5,
      field_goal: null,
    });
    const answer = (s: { yardsToGo: number }) => ({ values: values(s), success: {} }) as never;
    const spread = Array.from({ length: 50 }, (_, i) => ({ yardsToGo }: { yardsToGo: number }) => ({
      values: values({ yardsToGo }, (i - 24.5) / 5000),
    }));
    const at = (yardsToGo: number) => ({
      ...toFourth(situationOf(setup, 0, { yardsToGoal: 50, yardsToGo }, league), league),
    });
    const cell = cellOf(at, 10, answer, spread as never);
    expect(cell.then).toBe("punt");
    expect(cell.go).toBe(4);
    expect(cell.clear).toBeGreaterThan(0);
    expect(cell.clear).toBeLessThan(4);
  });
});

it("writes distances the way a coach reads them", () => {
  expect([0, 3, 10].map((n) => yardsText(n, 10))).toEqual(["–", "3", "10+"]);
  expect(yardsText(5, 5)).toBe("Any");
  const sure = (go: number, clear: number | null) => sureText({ go, clear, then: null }, 10);
  expect([sure(3, null), sure(3, 3), sure(5, 3), sure(5, 0), sure(0, 0)]).toEqual([
    "",
    "clear",
    "clear to 3",
    "close",
    "",
  ]);
});

it("gives the same calls before the refits are in", () => {
  for (const job of [
    { kind: "spot", margin: -3, spot: 40 } as const,
    { kind: "try", margin: -8 } as const,
  ]) {
    const first = work(job, setup, league, main, null);
    const full = work(job, setup, league, main, draws);
    expect(first).toEqual({ ...full, clear: null });
  }
});

it("calls a try even when the gap is under half a point", () => {
  const s = toFourth(situationOf(setup, 0, "try", league), league);
  const gap = main(s).values.go_two! - main(s).values.kick_one!;
  expect(tryOf(s, main, null).best === "even").toBe(Math.abs(gap) < 0.005);
});
