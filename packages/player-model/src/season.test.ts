import { describe, expect, it } from "vitest";
import { rng } from "./sim";
import {
  type Absence,
  absenceSteps,
  driftBetweenHalves,
  fitAbsenceCost,
  fitLinear,
  fitWinSd,
  homeEdge,
  normalCdf,
  records,
  rotationLoss,
  rotationShift,
  simulateRest,
  splitAt,
  srs,
  updateStrength,
  winProbability,
  winSpread,
  tiredGap,
  type Fixture,
  type Played,
  type SeasonModel,
  type SeasonTeam,
} from "./season";

/** Every pair plays home and away; each margin is exactly the rating gap plus the home edge. */
function roundRobin(ratings: Record<string, number>, edge: number): Played[] {
  const codes = Object.keys(ratings);
  const out: Played[] = [];
  let day = 1;
  for (const h of codes)
    for (const a of codes) {
      if (h === a) continue;
      const margin = ratings[h]! - ratings[a]! + edge;
      out.push([`2025-11-${String(day++).padStart(2, "0")}`, h, a, 100 + margin, 100]);
    }
  return out;
}

describe("records", () => {
  it("counts wins, losses and points for each team", () => {
    const r = records([
      ["2025-10-21", "BOS", "NYK", 110, 100],
      ["2025-10-23", "NYK", "BOS", 105, 99],
    ]);
    expect(r.get("BOS")).toEqual({ wins: 1, losses: 1, pointsFor: 209, pointsAgainst: 205 });
    expect(r.get("NYK")).toEqual({ wins: 1, losses: 1, pointsFor: 205, pointsAgainst: 209 });
  });
});

describe("homeEdge", () => {
  it("is the average home margin", () => {
    expect(
      homeEdge([
        ["d", "A", "B", 110, 100],
        ["d", "B", "A", 98, 102],
      ]),
    ).toBe(3);
  });
});

describe("srs", () => {
  // Basketball-Reference's Simple Rating System: a team's rating is its average margin plus
  // its opponents' average rating; here also net of the home edge.
  it("recovers ratings from a schedule with no noise", () => {
    const r = srs(roundRobin({ A: 5, B: 0, C: -5 }, 3), 3);
    expect(r.get("A")).toBeCloseTo(5, 6);
    expect(r.get("B")).toBeCloseTo(0, 6);
    expect(r.get("C")).toBeCloseTo(-5, 6);
  });

  it("credits a hard schedule and discounts an easy one", () => {
    // B split with A and D (raw margin 0); C beat D twice (raw margin +10). A is the best team
    // and D the worst, so B rates above 0 and C below 10.
    const games: Played[] = [
      ["d1", "A", "D", 120, 100],
      ["d2", "B", "D", 110, 100],
      ["d3", "C", "D", 110, 100],
      ["d4", "A", "B", 110, 100],
      ["d5", "C", "D", 110, 100],
    ];
    const r = srs(games, 0);
    expect(r.get("B")!).toBeGreaterThan(0);
    expect(r.get("C")!).toBeLessThan(10);
    expect(r.get("A")!).toBeGreaterThan(r.get("B")!);
  });
});

describe("normalCdf", () => {
  it("matches the standard normal table", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 5);
    expect(normalCdf(-1)).toBeCloseTo(0.158655, 5);
  });
});

describe("updateStrength", () => {
  it("weighs the prior and the results by their precision", () => {
    const s = updateStrength({ mean: 0, sd: 4 }, 6, 16, 12);
    const data = 16 / 144;
    const prior = 1 / 16;
    expect(s.weight).toBeCloseTo(data / (data + prior), 10);
    expect(s.mean).toBeCloseTo(6 * s.weight, 10);
    expect(s.sd).toBeCloseTo(1 / Math.sqrt(data + prior), 10);
  });

  it("is the prior before any games", () => {
    expect(updateStrength({ mean: 2, sd: 4 }, 9, 0, 12)).toEqual({ mean: 2, sd: 4, weight: 0 });
  });
});

describe("winProbability", () => {
  it("gives the home team its edge and is symmetric", () => {
    expect(winProbability(0, 0, 3, 12)).toBeCloseTo(normalCdf(3 / 12), 10);
    expect(winProbability(4, 1, 0, 12) + winProbability(1, 4, 0, 12)).toBeCloseTo(1, 10);
  });
});

// Who wins one game: a probit fit of each winner on the rating gap, P(home) = Φ(gap / s), after
// Stern (1991), "On the Probability of Winning a Football Game", The American Statistician
// 45(3), 179-183, where the margin is normal around the spread. Here s is fitted on winners.
describe("fitWinSd", () => {
  const draws = (seed: number, n: number) => {
    const rand = rng(seed);
    const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    return Array.from({ length: n }, () => ({ gap: 40 * rand() - 20, z: normal(), u: rand() }));
  };

  it("recovers the spread the winners were drawn with", () => {
    const g = draws(7, 20_000);
    const s = fitWinSd(
      g.map((x) => x.gap),
      g.map((x) => x.u < normalCdf(x.gap / 11)),
    );
    expect(Math.abs(s - 11)).toBeLessThan(0.4);
  });

  it("comes out under the margin spread when blowouts widen margins but not who wins", () => {
    const g = draws(11, 20_000);
    const margins = g.map(({ gap, z }) => {
      const m = gap + 10 * z;
      return Math.abs(m) > 15 ? m + 10 * Math.sign(m) : m;
    });
    const marginSd = Math.sqrt(
      margins.reduce((a, m, i) => a + (m - g[i]!.gap) ** 2, 0) / margins.length,
    );
    const s = fitWinSd(
      g.map((x) => x.gap),
      margins.map((m) => m > 0),
    );
    expect(marginSd).toBeGreaterThan(12);
    expect(Math.abs(s - 10)).toBeLessThan(0.4);
  });

  it("stays at its floor when the favorite always wins", () => {
    expect(fitWinSd([5, -3, 8], [true, false, true])).toBeCloseTo(4, 4);
  });
});

describe("winSpread", () => {
  it("uses the fitted who-wins spread, else the margin spread", () => {
    expect(winSpread({ gameSd: 13, winSd: 11 })).toBe(11);
    expect(winSpread({ gameSd: 13 })).toBe(13);
  });
});

const team = (code: string, conference: string, mean: number, wins = 10): SeasonTeam => ({
  code,
  conference,
  wins,
  losses: 10,
  strength: { mean, sd: 2 },
});
const EAST = Array.from({ length: 15 }, (_, i) => team(`E${i}`, "E", i - 7));
const WEST = Array.from({ length: 15 }, (_, i) => team(`W${i}`, "W", i - 7));
const LEAGUE = [...EAST, ...WEST];
const MODEL: SeasonModel = { edge: 2.5, gameSd: 12 };
/** Every team hosts every other once. */
const FIXTURES: Fixture[] = LEAGUE.flatMap((h) =>
  LEAGUE.filter((a) => a !== h).map((a) => ["2026-12-10", h.code, a.code] as Fixture),
);

describe("simulateRest", () => {
  it("keeps the wins already banked when nothing is left to play", () => {
    const f = simulateRest(LEAGUE, [], MODEL, { runs: 50, seed: 1 });
    for (const t of f.teams) {
      expect(t.p10).toBe(10);
      expect(t.p90).toBe(10);
      expect(t.mean).toBe(10);
      expect(t.remaining).toBe(0);
    }
  });

  it("adds only the games left, and repeats for a seed", () => {
    const a = simulateRest(LEAGUE, FIXTURES, MODEL, { runs: 200, seed: 7 });
    const b = simulateRest(LEAGUE, FIXTURES, MODEL, { runs: 200, seed: 7 });
    expect(a).toEqual(b);
    for (const t of a.teams) {
      expect(t.p10).toBeLessThanOrEqual(t.p25);
      expect(t.p25).toBeLessThanOrEqual(t.p50);
      expect(t.p50).toBeLessThanOrEqual(t.p75);
      expect(t.p75).toBeLessThanOrEqual(t.p90);
      expect(t.remaining).toBe(58);
      expect(t.p10).toBeGreaterThanOrEqual(10);
      expect(t.p90).toBeLessThanOrEqual(68);
      expect(t.histogram.reduce((s, n) => s + n, 0)).toBe(200);
    }
  });

  it("matches the expected wins when strength is known", () => {
    const known = LEAGUE.map((t) => ({ ...t, strength: { mean: t.strength.mean, sd: 0 } }));
    const f = simulateRest(known, FIXTURES, MODEL, { runs: 4000, seed: 3 });
    const mean = new Map(known.map((t) => [t.code, t.strength.mean]));
    for (const t of f.teams) {
      const expected =
        10 +
        FIXTURES.reduce((s, [, h, a]) => {
          if (h === t.code) return s + winProbability(mean.get(h)!, mean.get(a)!, 2.5, 12);
          if (a === t.code) return s + 1 - winProbability(mean.get(h)!, mean.get(a)!, 2.5, 12);
          return s;
        }, 0);
      expect(Math.abs(t.mean - expected)).toBeLessThan(0.25);
    }
  });

  it("seeds six playoff and four play-in teams a conference", () => {
    const f = simulateRest(LEAGUE, FIXTURES, MODEL, { runs: 300, seed: 5 });
    for (const c of ["E", "W"]) {
      const ts = f.teams.filter((t) => t.conference === c);
      expect(ts.reduce((s, t) => s + t.playoff, 0)).toBeCloseTo(6, 10);
      expect(ts.reduce((s, t) => s + t.playIn, 0)).toBeCloseTo(4, 10);
      for (const t of ts) expect(t.seeds.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 10);
    }
    const best = f.teams.find((t) => t.code === "E14")!;
    const worst = f.teams.find((t) => t.code === "E0")!;
    expect(best.mean).toBeGreaterThan(worst.mean + 10);
    expect(best.playoff).toBeGreaterThan(worst.playoff);
  });

  it("moves only what a shift touches, on the same random draws", () => {
    const opts = { runs: 1000, seed: 11 };
    const base = simulateRest(LEAGUE, FIXTURES, MODEL, opts);
    const shifted = simulateRest(LEAGUE, FIXTURES, MODEL, {
      ...opts,
      shift: { E7: { mean: 3, sd: 0 } },
    });
    const e7 = (f: typeof base) => f.teams.find((t) => t.code === "E7")!;
    expect(e7(shifted).mean - e7(base).mean).toBeGreaterThan(3);
    const w3 = (f: typeof base) => f.teams.find((t) => t.code === "W3")!;
    // A West team plays the East team twice: its wins move a little, not by noise.
    expect(Math.abs(w3(shifted).mean - w3(base).mean)).toBeLessThan(0.3);
  });
});

describe("splitAt", () => {
  it("cuts the season on the day the league average reaches a game count", () => {
    const played: Played[] = [
      ["2025-10-21", "A", "B", 100, 90],
      ["2025-10-21", "C", "D", 100, 90],
      ["2025-10-23", "A", "C", 100, 90],
      ["2025-10-23", "B", "D", 100, 90],
      ["2025-10-25", "A", "D", 100, 90],
    ];
    const s = splitAt(played, 2);
    expect(s.before).toHaveLength(4);
    expect(s.after).toEqual([["2025-10-25", "A", "D"]]);
    expect(s.afterResults).toEqual([["2025-10-25", "A", "D", 100, 90]]);
  });
});

describe("fitLinear", () => {
  it("recovers the coefficients of an exact plane", () => {
    const X = [
      [1, 0, 0],
      [1, 1, 0],
      [1, 0, 1],
      [1, 2, 3],
      [1, -1, 4],
    ];
    const y = X.map(([, a, b]) => 2 + 0.5 * a! - 1.5 * b!);
    const f = fitLinear(X, y);
    expect(f.coef[0]).toBeCloseTo(2, 10);
    expect(f.coef[1]).toBeCloseTo(0.5, 10);
    expect(f.coef[2]).toBeCloseTo(-1.5, 10);
    expect(f.r2).toBeCloseTo(1, 10);
    expect(f.residSd).toBeCloseTo(0, 10);
  });

  it("reports the residual spread on n − k degrees of freedom", () => {
    const f = fitLinear([[1], [1], [1], [1]], [1, 3, 1, 3]);
    expect(f.coef[0]).toBeCloseTo(2, 10);
    expect(f.residSd).toBeCloseTo(Math.sqrt(4 / 3), 10);
  });
});

describe("driftBetweenHalves", () => {
  it("is how far ratings move between halves beyond what sampling explains", () => {
    // Noise-free halves: every team's second-half rating moves by ±2, so with no game spread the
    // drift is exactly 2.
    const first = roundRobin({ A: 4, B: 0, C: -4, D: 0 }, 0);
    const second = roundRobin({ A: 6, B: -2, C: -2, D: -2 }, 0).map(
      ([, h, a, hs, as]) => ["2026-01-01", h, a, hs, as] as Played,
    );
    expect(driftBetweenHalves([[...first, ...second]], 0, 0, first.length / 2)).toBeCloseTo(2, 6);
  });

  it("subtracts the sampling noise of each half", () => {
    const first = roundRobin({ A: 4, B: 0, C: -4, D: 0 }, 0);
    const second = roundRobin({ A: 6, B: -2, C: -2, D: -2 }, 0).map(
      ([, h, a, hs, as]) => ["2026-01-01", h, a, hs, as] as Played,
    );
    // Each team plays 6 games a half: sampling adds 2·sd²/6 to the variance of the change.
    const d = driftBetweenHalves([[...first, ...second]], 0, 3, first.length / 2);
    expect(d).toBeCloseTo(Math.sqrt(Math.max(0, 4 - (2 * 9) / 6)), 6);
  });
});

describe("drift in the simulation", () => {
  it("widens the range of every team that has games left", () => {
    const opts = { runs: 2000, seed: 9 };
    const still = simulateRest(LEAGUE, FIXTURES, MODEL, opts);
    const moving = simulateRest(LEAGUE, FIXTURES, { ...MODEL, drift: 3 }, opts);
    const width = (f: typeof still) => f.teams.reduce((s, t) => s + t.p90 - t.p10, 0);
    expect(width(moving)).toBeGreaterThan(width(still));
  });
});

describe("a shift that starts later (a deal made on a later date)", () => {
  // docs/evals/season-sim-v1.md, "Timing": games before `shiftFrom` use the strength without the
  // deal, so the same deal is worth less the later it's made.
  const SPLIT: Fixture[] = FIXTURES.map(([, h, a], k) => [
    k % 2 ? "2027-01-20" : "2026-12-10",
    h,
    a,
  ]);
  const opts = { runs: 1000, seed: 13 };
  const e7 = (f: ReturnType<typeof simulateRest>) => f.teams.find((t) => t.code === "E7")!;
  const shift = { E7: { mean: 3, sd: 0 } };

  it("is the plain shift when it starts on or before the first game", () => {
    const a = simulateRest(LEAGUE, SPLIT, MODEL, { ...opts, shift });
    const b = simulateRest(LEAGUE, SPLIT, MODEL, { ...opts, shift, shiftFrom: "2026-12-10" });
    expect(b).toEqual(a);
  });

  it("changes nothing when it starts after the last game", () => {
    const base = simulateRest(LEAGUE, SPLIT, MODEL, opts);
    const late = simulateRest(LEAGUE, SPLIT, MODEL, { ...opts, shift, shiftFrom: "2027-03-01" });
    expect(late).toEqual(base);
  });

  it("moves wins less, but still some, when it starts halfway", () => {
    const base = e7(simulateRest(LEAGUE, SPLIT, MODEL, opts)).mean;
    const now = e7(simulateRest(LEAGUE, SPLIT, MODEL, { ...opts, shift })).mean - base;
    const mid =
      e7(simulateRest(LEAGUE, SPLIT, MODEL, { ...opts, shift, shiftFrom: "2027-01-01" })).mean -
      base;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(now);
    // Half the games are after the date: about half the gain.
    expect(mid / now).toBeGreaterThan(0.35);
    expect(mid / now).toBeLessThan(0.65);
  });
});

describe("rotationShift", () => {
  // docs/evals/season-sim-v1.md, "Trades": strength moves by the change in the top-8 projected
  // Game Score times the fitted rating points per Game Score, and the change is only as sure as
  // the projections of the players who enter or leave the top 8.
  const roster = (gs: number[]) => gs.map((g, i) => ({ key: `p${i}`, gs: g }));
  const opts = { perGs: 0.25, playerSd: 3, size: 3 };

  it("is zero, and certain, when the top group doesn't change", () => {
    const before = roster([20, 15, 10, 4]);
    const after = before.filter((p) => p.key !== "p3"); // the 4th man leaves
    const s = rotationShift(before, after, opts);
    expect(s.mean).toBe(0);
    expect(s.sd).toBe(0);
    expect(s.changed).toBe(0);
  });

  it("widens with an unsure slope, more for a bigger change", () => {
    const before = roster([20, 15, 10, 4]);
    const after = [...before, { key: "new", gs: 18 }];
    const sure = rotationShift(before, after, opts);
    const unsure = rotationShift(before, after, { ...opts, perGsSd: 0.1 });
    expect(unsure.mean).toBe(sure.mean);
    // 8 more points of Game Score, each worth 0.25 ± 0.1.
    expect(unsure.sd).toBeCloseTo(Math.hypot(sure.sd, 0.8), 10);
  });

  it("counts the gain over the player pushed out of the top group", () => {
    const before = roster([20, 15, 10, 4]);
    const after = [...before, { key: "new", gs: 18 }];
    const s = rotationShift(before, after, opts);
    // top 3 goes 20+15+10 = 45 to 20+18+15 = 53: +8 Game Score, 0.25 points each
    expect(s.gsBefore).toBe(45);
    expect(s.gsAfter).toBe(53);
    expect(s.mean).toBeCloseTo(2, 10);
    // one in (new), one out of the top 3 (p2): two projections that can miss
    expect(s.changed).toBe(2);
    expect(s.sd).toBeCloseTo(0.25 * 3 * Math.SQRT2, 10);
  });

  it("uses a player's own spread when he has one", () => {
    const s = rotationShift(
      roster([20, 15, 10]),
      [...roster([20, 15]), { key: "new", gs: 18, sd: 2 }],
      opts,
    );
    expect(s.sd).toBeCloseTo(0.25 * Math.hypot(3, 2), 10);
  });

  it("charges a team for a starter it sends out, and the bench player who moves up", () => {
    const before = roster([20, 15, 10, 4]);
    const after = before.filter((p) => p.key !== "p0");
    const s = rotationShift(before, after, opts);
    expect(s.mean).toBeCloseTo(0.25 * (4 - 20), 10);
    expect(s.changed).toBe(2);
  });

  it("gives the chance the move helps, from its mean and spread", () => {
    const before = roster([20, 15, 10]);
    const after = [...roster([20, 15]), { key: "new", gs: 10 }];
    const even = rotationShift(before, after, opts);
    expect(even.mean).toBe(0);
    expect(even.pBetter).toBeCloseTo(0.5, 6);
    const up = rotationShift(before, [...roster([20, 15]), { key: "new", gs: 10 + 12 }], opts);
    // +12 GS × 0.25 = +3 points; sd 0.25 × 3 × √2 ≈ 1.06: about 2.8 sd above zero
    expect(up.pBetter).toBeCloseTo(normalCdf(3 / (0.75 * Math.SQRT2)), 6);
  });
});

/**
 * Ties for a seed, broken the NBA's way (NBA tiebreaker procedures, 2024-25: two teams — head-
 * to-head, division leader, division record if in one division, conference record; three or
 * more — division leader, head-to-head among all, division record, conference record). Records
 * against playoff teams and point differential come next in the NBA's list and aren't modeled:
 * the rest is a coin flip. Every test banks the whole season, so the order is fixed.
 */
describe("tiebreakers", () => {
  const MODEL: SeasonModel = { edge: 0, gameSd: 12 };
  const team = (code: string, wins: number, division: string): SeasonTeam => ({
    code,
    conference: "East",
    division,
    wins,
    losses: 82 - wins,
    strength: { mean: 0, sd: 0 },
  });
  /** `n` games that `w` won against `l`. */
  const beat = (w: string, l: string, n: number): Played[] =>
    Array.from(
      { length: n },
      (_, k) => [`2026-11-${String(k + 1).padStart(2, "0")}`, w, l, 110, 100] as const,
    );
  const order = (teams: SeasonTeam[], played: Played[]) => {
    const f = simulateRest(teams, [], MODEL, { runs: 50, seed: 1, played });
    return f.teams
      .map((t) => ({ code: t.code, seed: t.seeds.findIndex((s) => s === 1) }))
      .sort((a, b) => a.seed - b.seed)
      .map((t) => t.code);
  };

  it("two teams: head-to-head first", () => {
    const teams = [team("B", 40, "Y"), team("A", 40, "X")];
    expect(order(teams, [...beat("A", "B", 3), ...beat("B", "A", 1)])).toEqual(["A", "B"]);
  });

  it("two teams: a division leader over a team that doesn't lead its division", () => {
    // A leads division X; B trails L in division Y. Head-to-head is even.
    const teams = [team("L", 45, "Y"), team("B", 40, "Y"), team("A", 40, "X")];
    const played = [...beat("A", "B", 2), ...beat("B", "A", 2)];
    expect(order(teams, played)).toEqual(["L", "A", "B"]);
  });

  it("two teams in one division: division record before conference record", () => {
    // A: 6-2 in the division but 6-6 in the conference; B: 4-4 and 8-4.
    const teams = [team("L", 45, "X"), team("B", 40, "X"), team("A", 40, "X"), team("D", 30, "Y")];
    const played = [
      ...beat("A", "B", 2),
      ...beat("B", "A", 2),
      ...beat("A", "L", 4),
      ...beat("B", "L", 2),
      ...beat("L", "B", 2),
      ...beat("B", "D", 4),
      ...beat("D", "A", 4),
    ];
    expect(order(teams, played)).toEqual(["L", "A", "B", "D"]);
  });

  it("two teams in different divisions, neither leading: conference record", () => {
    const teams = [
      team("LX", 50, "X"),
      team("LY", 49, "Y"),
      team("B", 40, "Y"),
      team("A", 40, "X"),
    ];
    const played = [
      ...beat("A", "B", 2),
      ...beat("B", "A", 2),
      ...beat("A", "LX", 3),
      ...beat("LX", "A", 1),
      ...beat("B", "LY", 1),
      ...beat("LY", "B", 3),
    ];
    expect(order(teams, played)).toEqual(["LX", "LY", "A", "B"]);
  });

  it("three teams: the division leader first, then head-to-head for the other two", () => {
    // B swept A, but A leads division X. Between B and C, C won the season series.
    const teams = [team("L", 50, "Y"), team("B", 40, "Y"), team("C", 40, "Y"), team("A", 40, "X")];
    const played = [...beat("B", "A", 4), ...beat("C", "B", 3), ...beat("B", "C", 1)];
    expect(order(teams, played)).toEqual(["L", "A", "C", "B"]);
  });

  it("is a coin flip when nothing separates them", () => {
    const teams = [
      { ...team("A", 40, "X"), division: undefined },
      { ...team("B", 40, "Y"), division: undefined },
    ];
    const f = simulateRest(teams, [], MODEL, { runs: 4000, seed: 3 });
    expect(f.teams[0]!.seeds[0]).toBeGreaterThan(0.45);
    expect(f.teams[0]!.seeds[0]).toBeLessThan(0.55);
  });
});

describe("absences", () => {
  const MODEL: SeasonModel = { edge: 0, gameSd: 12 };
  const teams: SeasonTeam[] = ["A", "B"].map((code) => ({
    code,
    conference: "East",
    wins: 0,
    losses: 0,
    strength: { mean: 0, sd: 0 },
  }));
  const fixtures: Fixture[] = Array.from({ length: 40 }, (_, k) => [
    `2026-12-${String(1 + (k % 28)).padStart(2, "0")}`,
    k % 2 ? "A" : "B",
    k % 2 ? "B" : "A",
  ]);
  const run = (absences?: Absence[]) =>
    simulateRest(teams, fixtures, MODEL, { runs: 3000, seed: 5, absences }).teams[0]!.mean;

  it("costs a team wins in the games before its player is back", () => {
    expect(run([{ code: "A", until: "2026-12-29", delta: -6 }])).toBeLessThan(run() - 3);
  });

  it("changes nothing once the player is back before the first game", () => {
    expect(run([{ code: "A", until: "2026-12-01", delta: -6 }])).toBe(run());
  });

  it("costs less when the player is back halfway", () => {
    const all = run([{ code: "A", until: "2026-12-29", delta: -6 }]);
    const half = run([{ code: "A", until: "2026-12-15", delta: -6 }]);
    expect(half).toBeGreaterThan(all);
    expect(half).toBeLessThan(run());
  });

  it("split at a date, two halves cost what the whole does", () => {
    const whole = run([{ code: "A", until: "2026-12-29", delta: -6 }]);
    const split = run([
      { code: "A", until: "2026-12-15", delta: -6 },
      { code: "A", from: "2026-12-15", until: "2026-12-29", delta: -6 },
    ]);
    expect(split).toBe(whole);
  });

  // The value of a move is the gap between two forecasts, so both have to know who's hurt.
  it("a shift is worth the same kind of gap with the same players out on both sides", () => {
    const out = [{ code: "A", until: "2026-12-29", delta: -6 }];
    const shifted = (absences?: Absence[]) =>
      simulateRest(teams, fixtures, MODEL, {
        runs: 3000,
        seed: 5,
        absences,
        shift: { A: { mean: 1, sd: 0 } },
      }).teams[0]!.mean;
    const fair = shifted(out) - run(out);
    expect(fair).toBeGreaterThan(0.5);
    expect(fair).toBeLessThan(1.6);
    // Mixing the two counts the injury as part of the move.
    expect(shifted() - run(out)).toBeGreaterThan(3);
  });
});

// docs/evals/season-sim-v1.md, "Injuries": who sat costs a team the drop in its top-8 projected
// Game Score, and the cost per point is fitted on real margins, not borrowed from trades.
describe("rotationLoss and absenceSteps: players out together cost what they cost together", () => {
  const roster = [20, 15, 12, 10, 9, 8, 7, 6, 5, 4].map((gs, i) => ({ key: `p${i}`, gs }));

  it("loses a player's Game Score and gains the next man in", () => {
    expect(rotationLoss(roster, new Set(["p0"]))).toBe(87 - 72);
    expect(rotationLoss(roster, new Set(["p9"]))).toBe(0);
    expect(rotationLoss(roster, new Set(["p0", "p1"]))).toBe(87 - 61);
  });

  it("charges two starters out at once for both, more than each alone", () => {
    const steps = absenceSteps(
      "A",
      roster,
      [
        { key: "p0", until: "2027-01-10" },
        { key: "p1", until: "2027-01-10" },
      ],
      1,
    );
    const together = steps.reduce((a, s) => a + s.delta, 0);
    const alone = rotationLoss(roster, new Set(["p0"])) + rotationLoss(roster, new Set(["p1"]));
    expect(together).toBe(-26);
    expect(together).toBeLessThan(-alone); // 15 + 10 alone: the 9th and 10th men both come in
  });

  it("charges each stretch for who is still out in it", () => {
    const steps = absenceSteps(
      "A",
      roster,
      [
        { key: "p1", until: "2026-12-20" },
        { key: "p0", until: "2027-01-10" },
      ],
      0.5,
    );
    const on = (d: string) => steps.reduce((a, s) => (d < s.until ? a + s.delta : a), 0);
    expect(on("2026-12-10")).toBeCloseTo(-26 * 0.5, 10); // both out
    expect(on("2026-12-25")).toBeCloseTo(-15 * 0.5, 10); // only p0
    expect(on("2027-01-15")).toBe(0);
  });
});

describe("srs with absences, and fitAbsenceCost", () => {
  // Three teams, every pairing home and away many times, margins built exactly from known
  // ratings, a 2-point home edge and 0.4 points per point of Game Score lost.
  const truth = new Map([
    ["A", 4],
    ["B", 0],
    ["C", -4],
  ]);
  const beta = 0.4;
  const games: Played[] = [];
  const lost: number[] = [];
  let k = 0;
  for (let rep = 0; rep < 30; rep++)
    for (const h of truth.keys())
      for (const a of truth.keys()) {
        if (h === a) continue;
        const d = ((k * 7) % 11) - 5; // home lost minus away lost, -5..5
        const margin = truth.get(h)! - truth.get(a)! + 2 - beta * d;
        games.push([`2026-11-${String(1 + (k % 28)).padStart(2, "0")}`, h, a, 100 + margin, 100]);
        lost.push(d);
        k++;
      }

  it("without the absences, the ratings are off; with them, exact", () => {
    const plain = srs(games, 2);
    const fixed = srs(
      games,
      2,
      1000,
      lost.map((d) => -beta * d),
    );
    for (const [c, r] of truth) expect(fixed.get(c)!).toBeCloseTo(r, 6);
    expect([...truth].some(([c, r]) => Math.abs(plain.get(c)! - r) > 0.01)).toBe(true);
  });

  it("recovers the cost per point of Game Score from the margins", () => {
    const fit = fitAbsenceCost([{ played: games, lost, edge: 2 }]);
    expect(fit.perGs).toBeCloseTo(beta, 4);
    expect(fit.n).toBe(games.length);
  });

  it("finds no cost when absences don't move margins", () => {
    const flat = games.map(
      ([d, h, a]) => [d, h, a, 100 + truth.get(h)! - truth.get(a)! + 2, 100] as Played,
    );
    expect(fitAbsenceCost([{ played: flat, lost, edge: 2 }]).perGs).toBeCloseTo(0, 6);
  });
});

// Second nights of back-to-backs cost about 2 to 3 points in real games, 2003-04 to 2025-26
// (docs/evals/season-sim-v1.md, "Rest").
describe("rest", () => {
  const schedule: Fixture[] = [
    ["2026-12-31", "AAA", "BBB"],
    ["2027-01-01", "AAA", "CCC"],
    ["2027-01-02", "CCC", "AAA"],
    ["2027-01-04", "BBB", "AAA"],
  ];

  it("finds who played the night before, across months and years", () => {
    expect(tiredGap(schedule)).toEqual([0, 1, 0, 0]);
    expect(tiredGap([...schedule].reverse())).toEqual([0, 0, 1, 0]);
  });

  it("counts a visitor's back-to-back for the home team", () => {
    expect(
      tiredGap([
        ["2027-01-01", "AAA", "BBB"],
        ["2027-01-02", "CCC", "AAA"],
      ]),
    ).toEqual([0, -1]);
  });
});
