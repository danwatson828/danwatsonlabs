import { describe, expect, it } from "vitest";
import type { DraftPick } from "@dwl/cba-rules";
import teamData from "../../../data/nba/team_seasons.json";
import playerData from "../../../data/nba/player_seasons.json";
import draftData from "../../../data/nba/draft_history.json";
import {
  draftValueCurve,
  backtestCarryover,
  carryWinPct,
  fitCarryover,
  fitPersistence,
  rosterYears,
  rosterYearsAfter,
  teamExperience,
  yearsIn,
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

describe("yearsIn: years in the league, for roster experience", () => {
  it("counts from the draft year: a rookie is 0, a fifth-year player 4", () => {
    expect(yearsIn(2026, 2026, 2026, 2013)).toBe(0);
    expect(yearsIn(2026, 2022, 2022, 2013)).toBe(4);
  });
  it("an undrafted player counts from the season first seen", () => {
    expect(yearsIn(2026, undefined, 2023, 2013)).toBe(3);
  });
  it("a veteran already in the data's first season, with no draft year, counts as 10", () => {
    expect(yearsIn(2016, undefined, 2013, 2013)).toBe(10);
  });
  it("caps at 10", () => {
    expect(yearsIn(2026, 2003, 2013, 2013)).toBe(10);
  });
});

describe("rosterYears and teamExperience: minutes-weighted years in the league", () => {
  it("weights each player by minutes", () => {
    expect(
      rosterYears([
        { minutes: 3000, years: 10 },
        { minutes: 1000, years: 2 },
      ]),
    ).toBe(8);
    expect(rosterYears([])).toBeUndefined();
  });
  it("groups by team and season and skips split seasons", () => {
    const exp = teamExperience(
      [
        {
          id: 1,
          seasons: [
            { season: 2020, team: "AAA", teams: 1, min: 2000 },
            { season: 2021, team: "BBB", teams: 2, min: 1500 },
          ],
        },
        { id: 2, seasons: [{ season: 2020, team: "AAA", teams: 1, min: 2000 }] },
      ],
      new Map([
        [1, 2014],
        [2, 2020],
      ]),
      2013,
    );
    expect(exp.get("AAA-2020")).toBe(3);
    expect(exp.has("BBB-2021")).toBe(false);
  });
});

describe("rosterYearsAfter: a trade moves its players' minutes and years", () => {
  it("a veteran out and a second-year player in makes the roster younger", () => {
    const team = { years: 5, minutes: 1000 };
    const after = rosterYearsAfter(
      team,
      [{ years: 10, minutes: 200 }],
      [{ years: 1, minutes: 200 }],
    );
    expect(after).toBeCloseTo(3.2, 10);
  });
  it("players with no minutes change nothing", () => {
    expect(rosterYearsAfter({ years: 5, minutes: 1000 }, [{ years: 10, minutes: 0 }], [])).toBe(5);
  });
});

describe("fitCarryover: margin and roster experience, k seasons later", () => {
  it("recovers both coefficients from a constructed league", () => {
    const rand = rng(11);
    const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    const rows = [];
    for (let t = 0; t < 30; t++) {
      let winPct = 0.5;
      for (let s = 2000; s < 2060; s++) {
        const margin = 5 * normal();
        const experience = 5 + 1.5 * normal();
        rows.push({ team: `T${t}`, season: s, winPct, margin, experience });
        winPct = 0.5 + 0.02 * margin - 0.015 * (experience - 5) + 0.08 * normal();
      }
    }
    const [l1, l2] = fitCarryover(rows, 2);
    expect(l1!.margin).toBeCloseTo(0.02, 2);
    expect(l1!.experience).toBeCloseTo(-0.015, 2);
    expect(l1!.meanExperience).toBeCloseTo(5, 0);
    expect(l1!.sd).toBeCloseTo(0.08, 2);
    // Two seasons on, nothing in this construction carries over.
    expect(Math.abs(l2!.margin)).toBeLessThan(0.003);
    expect(carryWinPct(l1!, 0, l1!.meanExperience)).toBe(0.5);
  });
});

// docs/evals/draft-value-v0.md: a later season's record from this season's margin and how
// old the roster is has to beat this season's record alone, on seasons held out of the fit.
describe("backtestCarryover on 2013-14 to 2025-26", () => {
  const drafted = new Map(
    (draftData.picks as { id: number | null; year: number }[]).flatMap((p) =>
      p.id ? [[p.id, p.year] as const] : [],
    ),
  );
  const exp = teamExperience(
    playerData.players as Parameters<typeof teamExperience>[0],
    drafted,
    2013,
  );
  const rows = (
    teamData.teams as {
      season: number;
      abbreviation: string;
      gp: number;
      wins: number;
      margin: number;
    }[]
  )
    .filter((r) => r.gp > 0 && exp.has(`${r.abbreviation}-${r.season}`))
    .map((r) => ({
      team: r.abbreviation,
      season: r.season,
      winPct: r.wins / r.gp,
      margin: r.margin,
      experience: exp.get(`${r.abbreviation}-${r.season}`)!,
    }));

  it.each([1, 2, 3])("beats the record alone, and .500 for everyone, %i season(s) on", (lag) => {
    const b = backtestCarryover(rows, lag);
    expect(b.n).toBeGreaterThan(250);
    expect(b.carryover).toBeLessThan(b.record);
    expect(b.carryover).toBeLessThan(b.flat);
  });

  it("three seasons on, the record alone is no better than .500 for everyone", () => {
    const b = backtestCarryover(rows, 3);
    expect(b.record).toBeGreaterThan(b.flat - 0.002);
  });

  it("older rosters fade: experience pulls a record down two and three seasons on", () => {
    const [, l2, l3] = fitCarryover(rows, 3);
    expect(l2!.experience).toBeLessThan(-0.02);
    expect(l3!.experience).toBeLessThan(-0.02);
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

  it("with carryover, an older roster's later picks land earlier than a young one's", () => {
    const sim = simulateDrafts({
      teams: TEAMS,
      season: season(3000),
      carryover: [{ lag: 1, margin: 0.02, experience: -0.03, meanExperience: 5, sd: 0.1, n: 0 }],
      experience: TEAMS.map((t) => (t.code === "T10" ? 9 : t.code === "T11" ? 1 : 5)),
      years: [2027, 2028],
      picks: [own(2028, "T10"), own(2028, "T11")],
      value,
      playIn: () => 0.5,
      seed: 6,
    });
    const [old, young] = sim.picks;
    expect(old!.expectedSlot).toBeLessThan(young!.expectedSlot - 3);
  });

  it("with carryover, a stronger team this season picks later next season", () => {
    const strong = (runs: number): SeasonRun[] =>
      season(runs).map((r) => ({ ...r, strength: TEAMS.map((t) => (t.code === "T05" ? 6 : 0)) }));
    const opts = {
      teams: TEAMS,
      carryover: [{ lag: 1, margin: 0.02, experience: 0, meanExperience: 5, sd: 0.1, n: 0 }],
      years: [2027, 2028],
      picks: [own(2028, "T05")],
      value,
      playIn: () => 0.5,
      seed: 7,
    };
    const flat = simulateDrafts({ ...opts, season: season(3000) }).picks[0]!;
    const up = simulateDrafts({ ...opts, season: strong(3000) }).picks[0]!;
    expect(up.expectedSlot).toBeGreaterThan(flat.expectedSlot + 3);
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
