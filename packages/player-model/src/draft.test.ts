import { describe, expect, it } from "vitest";
import type { DraftPick } from "@dwl/cba-rules";
import {
  draftValueCurve,
  fitPersistence,
  kernelSmooth,
  nonIncreasing,
  playoffTeams,
  protectedValue,
  simulateDrafts,
  swapValue,
  type HistoryPick,
  type SeasonRun,
} from "./draft";
import { rng } from "./sim";

// docs/evals/draft-value-v0.md

describe("smoothing", () => {
  it("a kernel average leaves a flat line flat", () => {
    expect(kernelSmooth([5, 5, 5, 5], [1, 2, 3, 4], () => 1.5)).toEqual(
      [5, 5, 5, 5].map(() => expect.closeTo(5, 10)),
    );
  });

  it("the fit never rises: [3, 1, 2] becomes [3, 1.5, 1.5]", () => {
    expect(nonIncreasing([3, 1, 2], [1, 1, 1])).toEqual([3, 1.5, 1.5]);
    expect(nonIncreasing([4, 3, 1], [1, 1, 1])).toEqual([4, 3, 1]);
  });

  it("violators pool by weight", () => {
    expect(nonIncreasing([1, 4], [3, 1])).toEqual([1.75, 1.75]);
  });
});

describe("draftValueCurve: four seasons at market value, net of salary", () => {
  const opts = {
    worth: (gs: number) => Math.max(0, gs) * 1_000_000,
    salary: (pick: number) => (pick <= 30 ? 2_000_000 : 1_000_000),
    guaranteed: (pick: number, year: number) => pick <= 30 && year < 2,
    starter: 10,
    rotation: 7,
  };
  const at = (pick: number, gs: number, g = 82): HistoryPick => ({
    year: 2010,
    pick,
    seasons: [0, 1, 2, 3].map(() => [g, gs] as [number, number]),
  });

  it("a full-season player at Game Score 12 is worth $48M over four years; surplus nets salary", () => {
    const c = draftValueCurve([at(1, 12)], opts);
    expect(c[0]!.raw).toBe(4 * 12_000_000 - 4 * 2_000_000);
  });

  it("a first-rounder who never plays costs his two guaranteed years; the option years cost nothing", () => {
    const c = draftValueCurve([at(1, 0, 0)], opts);
    expect(c[0]!.raw).toBe(-4_000_000);
    expect(c[0]!.bust).toBeCloseTo(1, 10);
  });

  it("a second-rounder's deal isn't guaranteed, so a bust costs nothing", () => {
    const c = draftValueCurve([at(31, 0, 0)], opts);
    expect(c[30]!.raw).toBe(0);
  });

  it("half a season counts half", () => {
    const c = draftValueCurve([at(1, 12, 41)], opts);
    expect(c[0]!.worth).toBeCloseTo(4 * 6_000_000, 0);
  });

  it("starters and rotation players are counted from seasons 3 and 4", () => {
    const c = draftValueCurve([at(1, 11), at(1, 8), at(1, 3)], opts);
    expect(c[0]!.n).toBe(3);
  });

  it("the smoothed curve never rises within a round", () => {
    const hist: HistoryPick[] = [];
    for (let pick = 1; pick <= 60; pick++)
      for (let y = 0; y < 5; y++)
        hist.push(at(pick, 14 - pick * 0.2 + ((pick * 7 + y * 3) % 5) - 2));
    const c = draftValueCurve(hist, opts);
    for (let i = 1; i < 30; i++)
      expect(c[i]!.surplus).toBeLessThanOrEqual(c[i - 1]!.surplus + 1e-6);
    for (let i = 31; i < 60; i++)
      expect(c[i]!.surplus).toBeLessThanOrEqual(c[i - 1]!.surplus + 1e-6);
  });
});

describe("fitPersistence: how much of a record carries over", () => {
  it("recovers rho from a constructed AR(1) league", () => {
    const rand = rng(5);
    const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    const rows = [];
    for (let t = 0; t < 30; t++) {
      let x = 0.5 + 0.15 * normal();
      for (let s = 2000; s < 2040; s++) {
        rows.push({ team: `T${t}`, season: s, winPct: x });
        x = 0.5 + 0.6 * (x - 0.5) + 0.1 * normal();
      }
    }
    const [l1, l2] = fitPersistence(rows, 2);
    expect(l1!.rho).toBeCloseTo(0.6, 1);
    expect(l1!.sd).toBeCloseTo(0.1, 1);
    expect(l2!.rho).toBeCloseTo(0.36, 1);
  });
});

const TEAMS = Array.from({ length: 30 }, (_, i) => ({
  code: `T${String(i + 1).padStart(2, "0")}`,
  conference: i % 2 ? "W" : "E",
}));

describe("playoffTeams: six seeds and two from the play-in per conference", () => {
  it("eight teams from each conference", () => {
    const wins = TEAMS.map((_, i) => 20 + i);
    const made = playoffTeams(
      TEAMS,
      wins,
      wins.map(() => 0),
      wins.map(() => 0),
      () => 0.5,
      rng(1),
    );
    expect(made.filter(Boolean)).toHaveLength(16);
    for (const c of ["E", "W"])
      expect(TEAMS.filter((t, i) => t.conference === c && made[i]).length).toBe(8);
  });

  it("a sure home win sends the 7th and 8th seeds through", () => {
    const wins = TEAMS.map((_, i) => 20 + i);
    const made = playoffTeams(
      TEAMS,
      wins,
      wins.map(() => 0),
      wins.map(() => 0),
      () => 1,
      rng(1),
    );
    // East (even indices) seeds 7 and 8 have the 7th and 8th most wins.
    const east = TEAMS.map((_, i) => i)
      .filter((i) => i % 2 === 0)
      .sort((a, b) => wins[b]! - wins[a]!);
    expect(made[east[6]!]).toBe(true);
    expect(made[east[7]!]).toBe(true);
    expect(made[east[8]!]).toBe(false);
  });
});

describe("simulateDrafts", () => {
  const own = (year: number, original: string, round = 1): DraftPick => ({
    year,
    round,
    original,
    text: "",
    holders: [original],
    terms: { type: "own" },
  });
  const season = (runs: number): SeasonRun[] =>
    Array.from({ length: runs }, () => ({
      wins: TEAMS.map((_, i) => 15 + 2 * i),
      place: TEAMS.map(() => 0),
      strength: TEAMS.map(() => 0),
    }));
  const value = (slot: number) => 61 - slot;

  it("the worst team's own pick lands at No. 3.66 on average (the lottery's odds)", () => {
    const sim = simulateDrafts({
      teams: TEAMS,
      season: season(4000),
      persistence: [{ lag: 1, rho: 0.6, sd: 0.1, n: 0 }],
      years: [2027],
      picks: TEAMS.map((t) => own(2027, t.code)),
      value,
      playIn: () => 0.5,
      seed: 3,
    });
    const worst = sim.picks.find((p) => p.original === "T01")!;
    expect(worst.expectedSlot).toBeGreaterThan(3.55);
    expect(worst.expectedSlot).toBeLessThan(3.78);
    expect(worst.slots.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(worst.holders).toEqual([{ team: "T01", p: 1, value: expect.closeTo(61 - 3.664, 0) }]);
  });

  it("a later draft drifts toward the middle: the worst team's pick moves later", () => {
    const sim = simulateDrafts({
      teams: TEAMS,
      season: season(2000),
      persistence: [{ lag: 1, rho: 0.6, sd: 0.1, n: 0 }],
      years: [2027, 2028, 2029],
      picks: [own(2027, "T01"), own(2028, "T01"), own(2029, "T01")],
      value,
      playIn: () => 0.5,
      seed: 4,
    });
    const [a, b, c] = sim.picks.map((p) => p.expectedSlot);
    expect(a!).toBeLessThan(b!);
    expect(b!).toBeLessThan(c!);
  });

  it("a protected pick is split between the two teams by how often it lands in each range", () => {
    const pick: DraftPick = {
      year: 2027,
      round: 1,
      original: "T01",
      text: "",
      holders: ["T01", "T30"],
      terms: {
        type: "split",
        split: [
          { team: "T01", from: 1, to: 4 },
          { team: "T30", from: 5, to: 30 },
        ],
      },
    };
    const sim = simulateDrafts({
      teams: TEAMS,
      season: season(4000),
      persistence: [{ lag: 1, rho: 0.6, sd: 0.1, n: 0 }],
      years: [2027],
      picks: [pick],
      value,
      playIn: () => 0.5,
      seed: 5,
    });
    const holders = Object.fromEntries(sim.picks[0]!.holders.map((h) => [h.team, h.p]));
    expect(holders.T01!).toBeCloseTo(0.521, 1);
    expect(holders.T30!).toBeCloseTo(0.479, 1);
  });
});

describe("pricing new terms from slot odds", () => {
  const odds = [0.25, 0.25, 0.25, 0.25];
  const v = (slot: number) => 10 - slot;

  it("top-2 protection: the buyer gets slots 3-4, the seller keeps 1-2", () => {
    const r = protectedValue(odds, v, 2);
    expect(r.conveys).toBe(0.5);
    expect(r.buyer).toBeCloseTo(0.25 * 7 + 0.25 * 6, 10);
    expect(r.seller).toBeCloseTo(0.25 * 9 + 0.25 * 8, 10);
  });

  it("a swap between two identical teams pays off when the other pick is better: (1 - sum p²) / 2 of the time", () => {
    const r = swapValue(odds, odds, v);
    expect(r.chance).toBeCloseTo((1 - 4 * 0.0625) / 2, 10);
    expect(r.gain).toBeGreaterThan(0);
  });
});
