import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { endingsFor, type Late } from "../scripts/late";

const shape: Late["shape"] = [3, 2, 4, 4, 17];
const size = shape.reduce((a, b) => a * b);
const side = {
  firstHalf: false,
  diff: -3,
  favored: 5,
  home: 1,
  timeouts: 2,
  opponentTimeouts: 1,
  secondHalfBall: 0,
};
/** Second 1, the 2, two timeouts to one, down 3. */
const at = (((1 * 2 + 1) * 4 + 2) * 4 + 1) * 17 - 3 + 8;

function saved(values: Record<string, number>) {
  const folder = mkdtempSync(join(tmpdir(), "late-"));
  for (const [name, value] of Object.entries(values)) {
    const table = new Int16Array(size);
    table[at] = value;
    writeFileSync(join(folder, `${name}.bin`), new Uint8Array(table.buffer));
  }
  return (name: string) => join(folder, `${name}.bin`);
}
const odds = (p: number) => Math.log(p / (1 - p));

it("reads the season's own table, then adds the spread", () => {
  const file = saved({ "fold-1-2004": 1000, "fold-1-2020": 3000 });
  const of = endingsFor({
    shape,
    step: 1000,
    weights: [0.1, 0.9, 0.4],
    table: file("fold-1-{season}"),
    less: null,
  });
  expect(odds(of(2004, 1).chance(side, 1, 2))).toBeCloseTo(0.1 + 0.9 * 1 + 0.4 * 0.5, 9);
  expect(odds(of(2020, 1).chance(side, 1, 2))).toBeCloseTo(0.1 + 0.9 * 3 + 0.4 * 0.5, 9);
});

it("moves a refit by what the season does to the group its game is in", () => {
  const file = saved({ draw: 500, "fold-0-2004": 900, "fold-0-now": 1200, "fold-3-2004": 100 });
  const of = endingsFor({
    shape,
    step: 1000,
    weights: [0, 1, 0],
    table: file("draw"),
    plus: file("fold-{fold}-{season}"),
    less: file("fold-0-now"),
  });
  expect(odds(of(2004, 0).chance(side, 1, 2))).toBeCloseTo(0.5 + 0.9 - 1.2, 9);
  expect(odds(of(2004, 3).chance(side, 1, 2))).toBeCloseTo(0.5 + 0.1 - 1.2, 9);
});
