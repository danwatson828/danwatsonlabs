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
  logLinear,
  nonIncreasing,
  playoffTeams,
  protectedValue,
  simulateDrafts,
  slotGameScore,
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

describe("logLinear: value on the log of the slot", () => {
  it("recovers a line in log(slot), at any starting slot", () => {
    const ys = [31, 32, 33, 34].map((s) => 9 - 2 * Math.log(s));
    expect(logLinear(ys, [1, 1, 1, 1], 31)).toEqual(ys.map((y) => expect.closeTo(y, 10)));
  });

  it("weights slots by drafts behind them", () => {
    // Two points on y = 10 - ln(slot) with weight; an outlier with none.
    const fit = logLinear([10, 10 - Math.log(2), 50], [5, 5, 0], 1);
    expect(fit[2]).toBeCloseTo(10 - Math.log(3), 10);
  });
});

// docs/evals/model-bakeoff.md: Game Score-seasons per pick, each class 2009-2022 predicted from
// the classes before it. pipelines/models scores the same split: 7.748 for the log-slot line,
// 7.886 for the kernel smoother it replaced, 8.110 for raw slot averages.
const LOG_LINEAR_MAE = 7.748;
describe("the slot curve out of sample", () => {
  const picks = (draftData.picks as unknown as HistoryPick[]).filter((p) => p.pick <= 60);
  const gsSeasons = {
    worth: (gs: number) => gs,
    salary: () => 0,
    guaranteed: () => true,
    starter: 99,
    rotation: 99,
  };
  const target = (p: HistoryPick) =>
    p.seasons.reduce((a, [g, gs]) => a + (g > 0 ? gs * Math.min(1, g / 82) : 0), 0);
  let line = 0;
  let raw = 0;
  let n = 0;
  for (let year = 2009; year <= 2022; year++) {
    const curve = draftValueCurve(
      picks.filter((p) => p.year < year),
      gsSeasons,
    );
    for (const p of picks.filter((x) => x.year === year)) {
      line += Math.abs(curve[p.pick - 1]!.worth - target(p));
      raw += Math.abs(curve[p.pick - 1]!.raw - target(p));
      n++;
    }
  }

  it("beats raw slot averages and matches the bake-off", () => {
    expect(line / n).toBeLessThan(raw / n);
    expect(line / n).toBeCloseTo(LOG_LINEAR_MAE, 2);
  });

  // The app prices Game Score at market value, flat at the minimum below replacement, so check
  // the line against the kernel smoother it replaced on surplus too, at a market like today's.
  it("beats the old kernel smoother on market-priced surplus", () => {
    const worth = (gs: number) => Math.min(50e6, Math.max(1.3e6, 2.3e6 + 2.5e6 * (gs - 6)));
    const salary = (pick: number) => (pick <= 30 ? 11e6 * Math.pow(pick, -0.42) : 1.3e6);
    const guaranteed = (pick: number, y: number) => pick <= 30 && y < 2;
    const opts = { worth, salary, guaranteed, starter: 99, rotation: 99 };
    const surplus = (p: HistoryPick) =>
      p.seasons.reduce((a, [g, gs], y) => {
        const w = g > 0 ? worth(gs) * Math.min(1, g / 82) : 0;
        const pay = salary(p.pick);
        return a + (guaranteed(p.pick, y) ? w - pay : Math.max(0, w - pay));
      }, 0);
    let lineMiss = 0;
    let kernelMiss = 0;
    for (let year = 2009; year <= 2022; year++) {
      const train = picks.filter((p) => p.year < year);
      const curve = draftValueCurve(train, opts);
      const ns = Array.from({ length: 60 }, (_, i) => train.filter((p) => p.pick === i + 1).length);
      const means = ns.map((k, i) =>
        k ? train.filter((p) => p.pick === i + 1).reduce((a, p) => a + surplus(p), 0) / k : 0,
      );
      const kernel = [0, 30].flatMap((o) =>
        nonIncreasing(
          kernelSmooth(means.slice(o, o + 30), ns.slice(o, o + 30), (i) => 1.2 + 0.12 * i),
          ns.slice(o, o + 30),
        ),
      );
      for (const p of picks.filter((x) => x.year === year)) {
        lineMiss += Math.abs(curve[p.pick - 1]!.surplus - surplus(p));
        kernelMiss += Math.abs(kernel[p.pick - 1]! - surplus(p));
      }
    }
    expect(lineMiss).toBeLessThan(kernelMiss);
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

// The rookie prior: a first-year player has no seasons to project from, so the forecast gives
// him what players taken at his slot averaged as rookies (docs/evals/season-sim-v1.md).
describe("slotGameScore: what a slot's players averaged in a season of their careers", () => {
  const picks = draftData.picks as unknown as HistoryPick[];

  it("is the same line draftValueCurve draws for each season", () => {
    const curve = draftValueCurve(picks, {
      worth: () => 0,
      salary: () => 0,
      guaranteed: () => false,
      starter: 10,
      rotation: 6,
    });
    for (const y of [0, 3])
      expect(slotGameScore(picks, y)).toEqual(curve.map((c) => c.gameScore[y]));
  });

  it("never rises within a round, and a top pick is worth more than the last first-rounder", () => {
    const gs = slotGameScore(picks, 0);
    for (let i = 1; i < 30; i++) expect(gs[i]!).toBeLessThanOrEqual(gs[i - 1]!);
    for (let i = 31; i < 60; i++) expect(gs[i]!).toBeLessThanOrEqual(gs[i - 1]!);
    expect(gs[0]!).toBeGreaterThan(2 * gs[29]!);
  });

  it("out of sample, it misses a rookie's season by less than one average for every slot", () => {
    const miss = { slot: 0, flat: 0, n: 0 };
    for (let year = 2010; year <= 2022; year++) {
      const before = picks.filter((p) => p.year < year);
      const line = slotGameScore(before, 0);
      const flat = before.reduce((a, p) => a + p.seasons[0]![1], 0) / before.length;
      for (const p of picks.filter((x) => x.year === year)) {
        miss.slot += Math.abs(p.seasons[0]![1] - line[p.pick - 1]!);
        miss.flat += Math.abs(p.seasons[0]![1] - flat);
        miss.n++;
      }
    }
    expect(miss.slot / miss.n).toBeLessThan(0.8 * (miss.flat / miss.n));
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
    // From 2013-14, as the app fits it (experience.ts): draft records start in 2003.
    .filter((r) => r.season >= 2013 && r.gp > 0 && exp.has(`${r.abbreviation}-${r.season}`))
    .map((r) => ({
      team: r.abbreviation,
      season: r.season,
      winPct: r.wins / r.gp,
      margin: r.margin,
      experience: exp.get(`${r.abbreviation}-${r.season}`)!,
    }));

  it.each([1, 2, 3])("beats the record alone, and .500 for everyone, %i season(s) on", (lag) => {
    const b = backtestCarryover(rows, lag);
    expect(b.n).toBeGreaterThanOrEqual(150);
    expect(b.carryover).toBeLessThan(b.record);
    expect(b.carryover).toBeLessThan(b.flat);
  });

  // docs/evals/model-bakeoff.md: pipelines/models scores the same three guesses, in wins.
  it.each([
    [1, 270, 10.13, 8.13, 7.95],
    [2, 210, 10.15, 9.94, 9.27],
    [3, 150, 10.12, 10.26, 9.75],
  ])("matches the bake-off %i season(s) on", (lag, n, flat, record, model) => {
    const b = backtestCarryover(rows, lag);
    expect(b.n).toBe(n);
    expect(b.flat * 82).toBeCloseTo(flat, 1);
    expect(b.record * 82).toBeCloseTo(record, 1);
    expect(b.carryover * 82).toBeCloseTo(model, 1);
  });

  it("never fits on a season it scores", () => {
    for (const lag of [1, 2, 3]) {
      const b = backtestCarryover(rows, lag);
      // The first scored season needs three seasons of pairs that ended by then.
      expect(b.seasons[0]).toBe(2013 + lag + 2);
    }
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
