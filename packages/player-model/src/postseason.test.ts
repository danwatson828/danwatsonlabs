import { describe, expect, it } from "vitest";
import {
  bestOfSeven,
  chalkBracket,
  gameSwing,
  playPostseason,
  scorePostseason,
  simulateSeason,
  STAGES,
} from "./postseason";
import { rng } from "./sim";
import {
  simulateRest,
  winProbability,
  type Fixture,
  type SeasonModel,
  type SeasonTeam,
} from "./season";

// Format (NBA Operations, "Play-In Tournament", 2021, permanent from 2023; playoff series
// 2-2-1-1-1, used in every round since the 2014 Finals):
// - Play-in, per conference: 7 hosts 8, the winner is the 7 seed. 9 hosts 10, the loser is out.
//   The loser of 7-8 hosts the winner of 9-10; that winner is the 8 seed.
// - Round 1: 1 v 8, 4 v 5, 3 v 6, 2 v 7. The 1/8 winner meets the 4/5 winner; 2/7 meets 3/6.
// - The better seed has home court in its conference; in the Finals, the better record.

const binomial = (n: number, k: number) => {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return c;
};
/** Same chance every game: win 4 before losing 4. */
const closedForm = (p: number) =>
  [0, 1, 2, 3].reduce((a, k) => a + binomial(3 + k, k) * p ** 4 * (1 - p) ** k, 0);

describe("bestOfSeven", () => {
  it("matches the closed form when home court doesn't matter", () => {
    for (const p of [0.3, 0.5, 0.62, 0.8]) expect(bestOfSeven(p, p)).toBeCloseTo(closedForm(p), 12);
  });

  it("plays games 1, 2, 5 and 7 at the better seed's arena", () => {
    // Wins every home game, loses every road game: 4-3, every time.
    expect(bestOfSeven(1, 0)).toBe(1);
    // And the reverse: it wins only games 3, 4 and 6.
    expect(bestOfSeven(0, 1)).toBe(0);
  });

  it("is a coin flip between equal teams, and home court helps", () => {
    expect(bestOfSeven(0.5, 0.5)).toBeCloseTo(0.5, 12);
    expect(bestOfSeven(0.6, 0.4)).toBeGreaterThan(0.5);
  });
});

const CODES = "ABCDEFGHIJKLMNO".split("");
/** Two 15-team conferences; team i of each has strength `of(i)`. */
function league(of: (i: number) => number, sd = 0): SeasonTeam[] {
  return ["East", "West"].flatMap((conference, c) =>
    CODES.map((x, i) => ({
      code: `${conference[0]}${x}`,
      conference,
      wins: 41 - i - c,
      losses: 41 + i + c,
      strength: { mean: of(i), sd },
    })),
  );
}
const MODEL: SeasonModel = { edge: 2, gameSd: 12 };

/** One postseason from final standings: wins and places as the regular season left them. */
function postseason(teams: SeasonTeam[], seed: number, model = MODEL) {
  const place = teams.map(
    (t) => teams.filter((u) => u.conference === t.conference && u.wins > t.wins).length,
  );
  return playPostseason(
    teams,
    {
      wins: teams.map((t) => t.wins),
      place,
      strength: teams.map((t) => t.strength.mean),
    },
    model,
    rng(seed),
  );
}

describe("playPostseason", () => {
  it("advances 16 teams, then 8, 4, 2 and one champion", () => {
    for (let s = 1; s <= 50; s++) {
      const reached = postseason(
        league(() => 0),
        s,
      );
      for (let round = 1; round <= 5; round++)
        expect(reached.filter((r) => r >= round)).toHaveLength(2 ** (5 - round));
    }
  });

  it("puts seeds 1-6 straight in, gives 7-10 the play-in, and leaves 11-15 out", () => {
    for (let s = 1; s <= 50; s++) {
      const reached = postseason(
        league(() => 0),
        s,
      );
      CODES.forEach((_, i) => {
        if (i < 6) expect(reached[i]).toBeGreaterThanOrEqual(1);
        if (i >= 10) expect(reached[i]).toBe(0);
      });
      // Exactly two of the four play-in teams per conference get in.
      expect(reached.slice(6, 10).filter((r) => r > 0)).toHaveLength(2);
    }
  });

  it("crowns a team that wins every game", () => {
    const teams = league(() => 0);
    teams[0] = { ...teams[0]!, strength: { mean: 100, sd: 0 } };
    for (let s = 1; s <= 20; s++) expect(postseason(teams, s)[0]).toBe(5);
  });

  it("without a play-in (before 2020-21), puts seeds 1-8 straight in and leaves 9-15 out", () => {
    // NBA Operations: the play-in began in 2020-21; before it, the top eight seeds made it.
    // Seeds 7 and 8 can't win a game, so they only get in if they are put in.
    const teams = league((i) => (i === 6 || i === 7 ? -100 : 0));
    for (let s = 1; s <= 30; s++) {
      const reached = postseason(teams, s, { ...MODEL, playIn: false });
      CODES.forEach((_, i) => {
        if (i < 8) expect(reached[i]).toBeGreaterThanOrEqual(1);
        else expect(reached[i]).toBe(0);
      });
      expect(reached[6]).toBe(1);
      expect(reached[7]).toBe(1);
    }
  });

  it("gives the loser of 7 v 8 a second chance against the 9-10 winner", () => {
    // Seeds 9 and 10 can't beat anyone, so 7 and 8 both get in, whoever wins their game.
    const teams = league((i) => (i === 8 || i === 9 ? -100 : 0));
    for (let s = 1; s <= 30; s++) {
      const reached = postseason(teams, s);
      expect(reached[8]).toBe(0);
      expect(reached[9]).toBe(0);
      expect(reached[6]).toBeGreaterThanOrEqual(1);
      expect(reached[7]).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("simulateSeason", () => {
  const teams = league((i) => 6 - i, 2);
  const fixtures: Fixture[] = teams.flatMap((h, i) =>
    teams
      .filter((_, j) => j !== i && (i + j) % 7 === 0)
      .map((a) => ["2027-01-01", h.code, a.code] as const),
  );

  it("leaves the regular-season forecast exactly as simulateRest has it", () => {
    const { forecast } = simulateSeason(teams, fixtures, MODEL, { runs: 300, seed: 11 });
    expect(forecast).toEqual(simulateRest(teams, fixtures, MODEL, { runs: 300, seed: 11 }));
  });

  it("decides every game, regular season and playoffs, with the who-wins spread", () => {
    // Margins as wide as you like change nothing once winSd is set: only winners are simulated.
    const wide = simulateSeason(
      teams,
      fixtures,
      { ...MODEL, gameSd: 1e6, winSd: MODEL.gameSd },
      {
        runs: 300,
        seed: 11,
      },
    );
    expect(wide).toEqual(simulateSeason(teams, fixtures, MODEL, { runs: 300, seed: 11 }));
  });

  it("gives odds that shrink round by round and sum to the slots in each round", () => {
    const { postseason: p } = simulateSeason(teams, fixtures, MODEL, { runs: 2000, seed: 3 });
    for (const t of p) {
      expect(t.playoffs).toBeGreaterThanOrEqual(t.round2);
      expect(t.round2).toBeGreaterThanOrEqual(t.confFinals);
      expect(t.confFinals).toBeGreaterThanOrEqual(t.finals);
      expect(t.finals).toBeGreaterThanOrEqual(t.title);
    }
    const sum = (k: "playoffs" | "round2" | "confFinals" | "finals" | "title") =>
      p.reduce((a, t) => a + t[k], 0);
    expect(sum("playoffs")).toBeCloseTo(16, 9);
    expect(sum("round2")).toBeCloseTo(8, 9);
    expect(sum("confFinals")).toBeCloseTo(4, 9);
    expect(sum("finals")).toBeCloseTo(2, 9);
    expect(sum("title")).toBeCloseTo(1, 9);
  });

  it("favors the strongest team, and is reproducible from its seed", () => {
    const a = simulateSeason(teams, fixtures, MODEL, { runs: 2000, seed: 5 });
    const b = simulateSeason(teams, fixtures, MODEL, { runs: 2000, seed: 5 });
    expect(a).toEqual(b);
    const best = a.postseason.toSorted((x, y) => y.title - x.title)[0]!;
    expect(best.code.endsWith("A")).toBe(true);
  });
});

describe("scorePostseason", () => {
  // Brier score (Brier 1950, Monthly Weather Review 78:1): mean squared gap between the odds
  // and what happened (1 or 0). Skill = 1 − score / the score of giving every team the same
  // odds, so 0 is no better than equal odds and 1 is perfect.
  const team = (odds: number[], reached: number) => ({
    odds: {
      playoffs: odds[0]!,
      round2: odds[1]!,
      confFinals: odds[2]!,
      finals: odds[3]!,
      title: odds[4]!,
    },
    reached,
  });

  it("names the five stages in order", () => {
    expect(STAGES.map((s) => s.reached)).toEqual([1, 2, 3, 4, 5]);
  });

  it("scores perfect odds 0, with full skill", () => {
    const rows = [team([1, 1, 1, 1, 1], 5), team([1, 1, 1, 1, 0], 4), team([0, 0, 0, 0, 0], 0)];
    for (const s of scorePostseason(rows)) {
      expect(s.brier).toBe(0);
      expect(s.skill).toBe(1);
    }
  });

  it("gives equal odds no skill", () => {
    // Two teams, one champion: equal odds are 0.5 at every stage.
    const rows = [team([1, 1, 1, 1, 1], 5), team([1, 1, 1, 1, 0], 4)];
    const title = scorePostseason([
      { ...rows[0]!, odds: { ...rows[0]!.odds, title: 0.5 } },
      { ...rows[1]!, odds: { ...rows[1]!.odds, title: 0.5 } },
    ]).find((s) => s.stage === "title")!;
    expect(title.brier).toBeCloseTo(0.25, 12);
    expect(title.base).toBeCloseTo(0.25, 12);
    expect(title.skill).toBeCloseTo(0, 12);
  });

  it("works a small case by hand", () => {
    // Title odds 0.6 and 0.2 for the champion and a team that went out: ((0.4)² + (0.2)²) / 2.
    const rows = [team([1, 1, 1, 1, 0.6], 5), team([1, 1, 1, 1, 0.2], 4)];
    const title = scorePostseason(rows).find((s) => s.stage === "title")!;
    expect(title.brier).toBeCloseTo(0.1, 12);
    expect(title.skill).toBeCloseTo(1 - 0.1 / 0.25, 12);
    expect(title.n).toBe(2);
  });
});

describe("chalkBracket", () => {
  // Seeds by projected wins; the better seed has home court; the favorite wins every series.
  const teams = ["East", "West"].flatMap((conference, c) =>
    CODES.map((x, i) => ({
      code: `${conference[0]}${x}`,
      conference,
      wins: 60 - 2 * i - c,
      strength: 8 - i - c / 2,
    })),
  );
  const b = chalkBracket(teams, MODEL);
  const east = b.conferences.find((c) => c.conference === "East")!;

  it("pairs round 1 as 1 v 8, 4 v 5, 3 v 6, 2 v 7", () => {
    expect(east.rounds[0]!.map((s) => [s.hiSeed, s.loSeed])).toEqual([
      [1, 8],
      [4, 5],
      [3, 6],
      [2, 7],
    ]);
  });

  it("gives each series its best-of-seven odds at today's strengths", () => {
    const s = east.rounds[0]![0]!;
    const hi = teams.find((t) => t.code === s.hi)!.strength;
    const lo = teams.find((t) => t.code === s.lo)!.strength;
    const home = winProbability(hi, lo, MODEL.edge, MODEL.gameSd);
    const away = 1 - winProbability(lo, hi, MODEL.edge, MODEL.gameSd);
    expect(s.p).toBeCloseTo(bestOfSeven(home, away), 12);
  });

  it("prices each series with the who-wins spread", () => {
    const wide = chalkBracket(teams, { ...MODEL, gameSd: 1e6, winSd: MODEL.gameSd });
    expect(wide).toEqual(b);
  });

  it("advances the favorite each round, down to one champion", () => {
    expect(east.rounds.map((r) => r.length)).toEqual([4, 2, 1]);
    expect(east.rounds[1]![0]!.hi).toBe("EA");
    expect(b.finals.hi).toBe("EA"); // more projected wins than the West's best
    expect(b.champion).toBe("EA");
  });
});

describe("gameSwing", () => {
  const teams = league((i) => 6 - i, 2);
  const fixtures: Fixture[] = teams.flatMap((h, i) =>
    teams
      .filter((_, j) => j !== i && (i + j) % 5 === 0)
      .map((a) => ["2027-01-02", h.code, a.code] as const),
  );
  // A game between two East teams in the middle of the race.
  const index = fixtures.findIndex(([, h, a]) => h === "EE" && a === "EG");

  it("banks the result it's given and plays the rest", () => {
    const s = gameSwing(teams, fixtures, MODEL, index, { runs: 500, seed: 2 });
    expect(s.home).toBe("EE");
    expect(s.away).toBe("EG");
    expect(s.ifHomeWins.forecast.teams.find((t) => t.code === "EE")!.wins).toBe(
      teams.find((t) => t.code === "EE")!.wins + 1,
    );
    expect(s.ifAwayWins.forecast.teams.find((t) => t.code === "EG")!.wins).toBe(
      teams.find((t) => t.code === "EG")!.wins + 1,
    );
  });

  it("helps a team's odds when it wins", () => {
    const s = gameSwing(teams, fixtures, MODEL, index, { runs: 2000, seed: 4 });
    expect(s.swing.home.top6).toBeGreaterThan(0);
    expect(s.swing.away.top6).toBeGreaterThan(0);
  });

  it("counts what the result does to everyone, at least the two teams' own swings", () => {
    const s = gameSwing(teams, fixtures, MODEL, index, { runs: 2000, seed: 4 });
    // Six top-6 places per conference: what one team gains, others lose, so half the total
    // movement is at least the average of the two teams' own swings.
    expect(s.moved.top6).toBeGreaterThanOrEqual((s.swing.home.top6 + s.swing.away.top6) / 2);
    // Both teams are East: the West can't move on an East game except through the Finals.
    const westMoved = teams
      .filter((t) => t.conference === "West")
      .reduce((a, t) => {
        const w = s.ifHomeWins.forecast.teams.find((x) => x.code === t.code)!.playoff;
        const l = s.ifAwayWins.forecast.teams.find((x) => x.code === t.code)!.playoff;
        return a + Math.abs(w - l);
      }, 0);
    expect(westMoved).toBe(0);
  });
});
