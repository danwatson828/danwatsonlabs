import { describe, expect, it } from "vitest";
import contracts from "../../../data/nba/contracts.json";
import data from "../../../data/nba/player_seasons.json";
import {
  ageAdjust,
  ageOn,
  agingDeltas,
  agingFor,
  fitAgingCurve,
  type AgingCurve,
  matchBirthDates,
  nameKey,
  sameName,
} from "./aging";
import { backtest, type PlayerHistory, type Projection, type SeasonLine } from "./model";

// docs/methods/nba-projections-plan.md, step 2: "adjust for age with an aging curve estimated from
// our own data". Method: the delta method (each player's change between consecutive seasons,
// grouped by age, weighted by the harmonic mean of his minutes in the two seasons), smoothed
// with a weighted quadratic in age.

const zero: Omit<SeasonLine, "season" | "gp" | "min"> = {
  pts: 0,
  reb: 0,
  oreb: 0,
  dreb: 0,
  ast: 0,
  stl: 0,
  blk: 0,
  tov: 0,
  pf: 0,
  fg3m: 0,
  fga: 0,
  fta: 0,
  fgm: 0,
  ftm: 0,
};
/** A season whose Game Score per 36 is `gs36` (points only, so Game Score = points). */
const line = (season: number, gs36: number, min = 1800): SeasonLine => ({
  ...zero,
  season,
  gp: 60,
  min,
  pts: (gs36 * min) / 36,
});
const player = (id: number, birthDate: string, seasons: SeasonLine[]) => ({
  id,
  name: `P${id}`,
  position: "G",
  team: "AAA",
  birthDate,
  seasons,
});

describe("ageOn", () => {
  it("is age on Feb 1 of the season's second year", () => {
    expect(ageOn("2000-02-01", 2025)).toBe(26); // 2025-26 season, Feb 1 2026
    expect(ageOn("2000-02-02", 2025)).toBe(25);
  });
});

describe("agingDeltas", () => {
  it("records each player's change in Game Score per 36, at his age in the first season", () => {
    const p: PlayerHistory = player(1, "2001-06-01", [line(2023, 10), line(2024, 12)]);
    const d = agingDeltas([p], [2023]);
    expect(d).toEqual([{ age: 22, delta: 2, weight: 1800 }]);
  });

  it("weights by the harmonic mean of the two seasons' minutes", () => {
    const p = player(1, "2001-06-01", [line(2023, 10, 600), line(2024, 12, 1800)]);
    expect(agingDeltas([p], [2023])[0]!.weight).toBeCloseTo(900); // 2·600·1800 / 2400
  });

  it("skips players without a birth date, a next season, or enough minutes", () => {
    const ps = [
      { ...player(1, "2001-06-01", [line(2023, 10), line(2024, 12)]), birthDate: undefined },
      player(2, "2001-06-01", [line(2023, 10)]),
      player(3, "2001-06-01", [line(2023, 10, 100), line(2024, 12)]),
    ];
    expect(agingDeltas(ps, [2023], 250)).toEqual([]);
  });
});

describe("fitAgingCurve", () => {
  it("recovers a quadratic from exact points", () => {
    const f = (a: number) => 4 - 0.02 * (a - 20) ** 2; // peaks at 20, crosses zero at ~34
    const pts = [20, 23, 26, 29, 32, 35].map((age) => ({ age, delta: f(age), weight: 1 }));
    const c = fitAgingCurve(pts);
    for (const a of [21, 27, 33]) expect(c.at(a)).toBeCloseTo(f(a), 6);
  });

  it("holds the curve flat outside the ages it saw", () => {
    const pts = [22, 26, 30, 34].map((age) => ({ age, delta: 30 - age, weight: 1 }));
    const c = fitAgingCurve(pts);
    expect(c.at(18)).toBeCloseTo(c.at(22));
    expect(c.at(40)).toBeCloseTo(c.at(34));
  });

  it("never turns back up after its low point", () => {
    // A U shape with its low at 32: past it, the fit stays at the low, not rising again. The
    // upturn in real data comes from survivors: only players still good enough keep playing.
    const f = (a: number) => 0.01 * (a - 32) ** 2 - 1;
    const pts = [20, 24, 28, 32, 36, 40].map((age) => ({ age, delta: f(age), weight: 1 }));
    const c = fitAgingCurve(pts);
    expect(c.at(32)).toBeCloseTo(-1, 6);
    expect(c.at(36)).toBeCloseTo(-1, 6);
    expect(c.at(40)).toBeCloseTo(-1, 6);
    expect(c.at(28)).toBeCloseTo(f(28), 6);
  });

  it("returns a flat zero curve with too little data", () => {
    expect(fitAgingCurve([{ age: 25, delta: 1, weight: 1 }]).at(25)).toBe(0);
  });
});

describe("ageAdjust", () => {
  const proj = { gameScore: 10, mpg: 18 } as Projection;
  const curve: AgingCurve = { at: (a) => (a < 27 ? 1 : -2), minAge: 19, maxAge: 38, n: 10 };

  it("adds one season of the curve, scaled from per 36 to his minutes", () => {
    const r = ageAdjust(proj, 24, curve);
    expect(r.gameScore).toBeCloseTo(10.5);
    expect(r.ageAdjustment).toBeCloseTo(0.5);
  });

  it("uses his age last season, the start of the year he's aging through", () => {
    expect(ageAdjust(proj, 30, curve).gameScore).toBeCloseTo(9);
  });

  it("leaves the projection alone with no age", () => {
    expect(ageAdjust(proj, undefined, curve)).toEqual({ ...proj, ageAdjustment: 0 });
  });
});

// The sources spell some players differently: the contracts data uses what the team calls him,
// the box scores his registered name. Every pair below is one player in this season's data.
describe("sameName", () => {
  it("takes a short first name for the long one", () => {
    expect(sameName("Ron Holland", "Ronald Holland II")).toBe(true);
    expect(sameName("Herb Jones", "Herbert Jones")).toBe(true);
    expect(sameName("Alex Sarr", "Alexandre Sarr")).toBe(true);
    expect(sameName("Sviatoslav Mykhailiuk", "Svi Mykhailiuk")).toBe(true);
  });
  it("knows nicknames that aren't short forms", () => {
    expect(sameName("Bub Carrington", "Carlton Carrington")).toBe(true);
    expect(sameName("Ace Bailey", "Airious Bailey")).toBe(true);
    expect(sameName("Bones Hyland", "Nah'Shon Hyland")).toBe(true);
  });
  it("matches a family name written first", () => {
    expect(sameName("Yang Hansen", "Hansen Yang")).toBe(true);
  });
  it("keeps different people apart", () => {
    expect(sameName("Jalen Williams", "Jaylin Williams")).toBe(false);
    expect(sameName("Marcus Morris", "Markieff Morris")).toBe(false);
    expect(sameName("Olivier Sarr", "Alexandre Sarr")).toBe(false);
    expect(sameName("Jalen Johnson", "Jalen Green")).toBe(false);
  });
});

describe("matchBirthDates", () => {
  it("matches names across sources, ignoring accents, punctuation and suffixes", () => {
    expect(nameKey("Nikola Jokić")).toBe("nikola jokic");
    expect(nameKey("Kelly Oubre Jr.")).toBe("kelly oubre");
    expect(nameKey("De'Aaron Fox")).toBe("deaaron fox");
    const [a, b] = matchBirthDates(
      [player(1, "", []), player(2, "", [])].map((p, i) => ({
        ...p,
        name: ["Nikola Jokić", "X Y"][i]!,
      })),
      [{ name: "Nikola Jokic", birthDate: "1995-02-19" }],
    );
    expect(a!.birthDate).toBe("1995-02-19");
    expect(b!.birthDate).toBeUndefined();
  });

  it("drops a name two people share rather than guess", () => {
    const [a] = matchBirthDates(
      [{ ...player(1, "", []), name: "Same Name" }],
      [
        { name: "Same Name", birthDate: "1990-01-01" },
        { name: "Same Name", birthDate: "2000-01-01" },
      ],
    );
    expect(a!.birthDate).toBeUndefined();
  });
});

describe("age curve on real data (BallDontLie via NBA Analytics; birth dates from contracts.json)", () => {
  const people = contracts.teams.flatMap((t) => t.players);
  const players = matchBirthDates(data.players as PlayerHistory[], people);

  it("fits only on the last two season pairs the target couldn't see", () => {
    expect(agingFor(players, 2025).fromSeasons).toEqual([2022, 2023]);
    expect(agingFor(players, 2026).fromSeasons).toEqual([2023, 2024]);
  });

  it("rises for young players and falls for old ones", () => {
    const { curve } = agingFor(players, 2026);
    expect(curve.at(21)).toBeGreaterThan(0);
    expect(curve.at(33)).toBeLessThan(0);
  });

  it("projecting 2025-26, beats the model without it (fitted on 2022-23 to 2024-25 only)", () => {
    const { adjust } = agingFor(players, 2025);
    const plain = backtest(players, 2025);
    const aged = backtest(players, 2025, 500, adjust);
    expect(aged.n).toBe(plain.n);
    expect(aged.modelMae).toBeLessThan(plain.modelMae);
  });
});
