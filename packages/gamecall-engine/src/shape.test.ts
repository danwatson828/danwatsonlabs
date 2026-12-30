import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { gunzip, readFits } from "./fit";
import { engine } from "./fourth";
import { shapeOf, type Shape } from "./shape";
import { DEFAULT, stateOf, type Situation } from "./situation";
import { conclude, type Row } from "./summary";

const row = (wins: number[], margin: number): Pick<Row, "wins" | "margin"> => ({ wins, margin });
/** 50 refits, evenly spread. */
const even = (low: number, high: number) =>
  Array.from({ length: 50 }, (_, i) => low + ((high - low) * i) / 49);

/** The part of the drawn curve's area between two chances. */
function area({ points }: Shape, low: number, high: number) {
  let all = 0;
  let inside = 0;
  for (let i = 1; i < points.length; i++) {
    const [[a, h], [b, k]] = [points[i - 1]!, points[i]!];
    const piece = ((b - a) * (h + k)) / 2;
    all += piece;
    const cut = Math.max(0, Math.min(b, high) - Math.max(a, low));
    inside += b > a ? (piece * cut) / (b - a) : 0;
  }
  return inside / all;
}
const peaks = ({ points }: Shape) =>
  points.filter(([, h], i) => h > (points[i - 1]?.[1] ?? 0) && h >= (points[i + 1]?.[1] ?? 0))
    .length;

const load = async (name: string) => {
  const file = readFileSync(new URL(`../../../data/nfl/gamecall/${name}`, import.meta.url));
  return readFits(await gunzip(new Uint8Array(file).buffer)).map(engine);
};
const STATES: Partial<Situation>[] = [
  {},
  { minutes: 4 },
  { minutes: 1, seconds: 30 },
  { quarter: 1, yardsToGo: 12, yardsToGoal: 80 },
  { quarter: 2, yardsToGo: 1, yardsToGoal: 1 },
  { quarter: 4, minutes: 3, score: { home: 45, away: 3 } },
  { quarter: 4, minutes: 3, score: { home: 3, away: 45 } },
  { quarter: 4, minutes: 0, seconds: 50, score: { home: 18, away: 20 } },
  { moment: "try" },
  { moment: "kickoff" },
  { moment: 1, yardsToGo: 10 },
  { quarter: 5, minutes: 5, yardsToGoal: 30 },
  { quarter: 5, minutes: 5, firstDrive: false },
  { quarter: 5, moment: "try", score: { home: 26, away: 28 } },
];

it("keeps 90% of every shape inside the range the page gives", async () => {
  const [main] = await load("model.bin.gz");
  const draws = await load("draws.bin.gz");
  for (const change of STATES) {
    const state = stateOf({ ...DEFAULT, ...change }, { spread: 1.5, total: 45 });
    const values = draws.map((d) => d(state).values);
    for (const r of conclude(state, main!(state), values).summary.rows) {
      const shape = shapeOf(r)!;
      const [low, high] = r.winRange!;
      expect(shape.at(0.05)).toBeCloseTo(low, 6);
      expect(shape.at(0.95)).toBeCloseTo(high, 6);
      const cut = shape.points[0]![0] === 0 || shape.points.at(-1)![0] === 1;
      if (!cut) expect(area(shape, low, high)).toBeCloseTo(0.9, 1.7);
      expect(peaks(shape)).toBe(1);
      expect(shape.points.every(([p, h]) => p >= 0 && p <= 1 && h >= 0 && h <= 1)).toBe(true);
    }
  }
});

it("is wider than the refits alone, by the margin", () => {
  const wins = even(0.45, 0.55);
  const alone = shapeOf(row(wins, 0))!;
  const shown = shapeOf(row(wins, 0.03))!;
  expect(alone.at(0.05) - shown.at(0.05)).toBeCloseTo(0.03, 6);
  expect(shown.at(0.95) - alone.at(0.95)).toBeCloseTo(0.03, 6);
});

it("draws one bump, not the noise between 50 refits", () => {
  const clumps = Array.from({ length: 50 }, (_, i) => 0.4 + 0.05 * (i % 3) + 0.0002 * i);
  expect(peaks(shapeOf(row(clumps, 0))!)).toBe(1);
});

it("stops at 0% and 100%", () => {
  const low = shapeOf(row(even(0, 0.04), 0.02))!;
  expect(low.at(0.05)).toBe(0);
  expect(low.points[0]![0]).toBe(0);
  expect(low.points[0]![1]).toBeGreaterThan(0);
  const high = shapeOf(row(even(0.96, 1), 0.02))!;
  expect(high.at(0.95)).toBe(1);
  expect(high.points.at(-1)![0]).toBe(1);
});

it("still has a shape when the refits all agree", () => {
  const sure = shapeOf(row(Array<number>(50).fill(0.5), 0))!;
  expect(sure.at(0.5)).toBeCloseTo(0.5, 6);
  expect(sure.points.flat().every(Number.isFinite)).toBe(true);
  expect(sure.points.length).toBeGreaterThan(2);
  expect(
    shapeOf(row(Array<number>(50).fill(0), 0))!
      .points.flat()
      .every(Number.isFinite),
  ).toBe(true);
});

it("has nothing to draw until the refits are in", () => {
  expect(shapeOf({ wins: null, margin: 0 })).toBeNull();
});
