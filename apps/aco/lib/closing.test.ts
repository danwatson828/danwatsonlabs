import { describe, expect, it, vi } from "vitest";
import { models, performanceRows } from "./data";
import { metricOf, presetRate, standing, DEFAULT_CRITERIA, choosePeers } from "./performance";
import {
  bandLabel,
  bandOf,
  caughtUp,
  everyLever,
  type Cell,
  type Closing,
  type LeverClosing,
} from "./closing";
import { LEVERS } from "./match";
import { YEARS } from "./types";

vi.mock("server-only", () => ({}));

// docs/methods/aco-gap-closing.md, rule 2: the pipeline's targets are the page's.
describe("gap closing uses the app's targets", () => {
  const targets = models.gap_closing.levers;
  for (const year of YEARS) {
    it(`counts the same ACOs behind, and the same gaps, in PY${year}`, () => {
      const all = performanceRows(year);
      for (const { metric } of LEVERS) {
        let behind = 0;
        let gaps = 0;
        for (const me of all) {
          const s = standing(me, choosePeers(me, all, DEFAULT_CRITERIA), metricOf(metric));
          if (!s || s.value === 0) continue;
          const target = presetRate(s, 75);
          if (target >= s.value) continue;
          behind++;
          gaps += 1 - target / s.value;
        }
        const got = targets[metric as keyof typeof targets].targets[String(year) as "2022"];
        expect({ metric, behind }).toEqual({ metric, behind: got.behind });
        expect(gaps).toBeCloseTo(got.gap_sum, 3);
      }
    });
  }
});

describe("what the page says about catching up", () => {
  const bands = [0.05, 0.1, 0.2];
  const cell = (starts: number, left: number, reached: number, shown = true): Cell => ({
    starts,
    left,
    followed: starts - left,
    reached,
    shown,
  });
  const lever = (three: boolean, passes = true): LeverClosing => ({
    passes,
    horizons: {
      "1": { bands: [cell(9, 1, 2), cell(9, 1, 2), cell(376, 45, 6), cell(9, 1, 0, false)] },
      "2": { bands: [cell(9, 1, 2), cell(9, 1, 2), cell(252, 57, 5), cell(9, 1, 0, false)] },
      "3": { bands: [cell(9, 1, 2), cell(9, 1, 2), cell(129, 39, 2, three), cell(9, 1, 0)] },
    },
  });

  it("names the band, a year on and the longest horizon shown", () => {
    expect(caughtUp(0.15, lever(true), bands)).toBe(
      "Of 376 ACOs 10% to 20% behind in PY2022–24, 6 were at the top quarter a year later and 45 had left. Three years on: 2 of 129, with 39 gone.",
    );
    expect(caughtUp(0.15, lever(false), bands)).toContain("Two years on: 5 of 252, with 57 gone.");
  });
  it("labels every band, edges included", () => {
    expect([0.01, 0.05, 0.1, 0.2, 0.9].map((g) => bandLabel(bandOf(g, bands), bands))).toEqual([
      "under 5%",
      "5% to 10%",
      "10% to 20%",
      "20% or more",
      "20% or more",
    ]);
  });
  it("says nothing where a rule failed, the band is too small or there is no gap", () => {
    expect(caughtUp(0.15, lever(true, false), bands)).toBeNull();
    expect(caughtUp(0.5, lever(true), bands)).toBeNull();
    expect(caughtUp(0, lever(true), bands)).toBeNull();
    expect(caughtUp(0.15, undefined, bands)).toBeNull();
  });
  it("one is singular", () => {
    const one = lever(true);
    one.horizons["1"].bands[2] = cell(376, 45, 1);
    expect(caughtUp(0.15, one, bands)).toContain(", 1 was at the top quarter");
  });

  const closing = (reached: number, shown = true): Closing => ({
    bands,
    levers: {},
    every_lever: {
      horizons: { "1": cell(1373, 165, reached), "2": cell(9, 1, 0), "3": cell(9, 1, 0) },
    },
    shown_beside_upside: shown,
  });
  it("puts the all-levers figure beside the upside only if every lever passed", () => {
    expect(everyLever(closing(8))).toBe("Under 1% of ACOs behind got there within a year");
    expect(everyLever(closing(60))).toBe("5% of ACOs behind got there within a year");
    expect(everyLever(closing(8, false))).toBeNull();
  });
  it("the data says what the method page says", () => {
    const g = models.gap_closing as unknown as Closing;
    expect(g.shown_beside_upside).toBe(true);
    expect(everyLever(g)).toBe("Under 1% of ACOs behind got there within a year");
    // The front page says running time backwards puts as many there, at every horizon.
    for (const c of Object.values(g.every_lever.horizons)) {
      expect(c.beyond_chance!.backward_reached_share).toBeGreaterThanOrEqual(
        c.reached / c.followed,
      );
    }
  });
});
