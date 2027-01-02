/** Matching and widening for similar situations, and counts against the decisions table. */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { DEFAULT, type Situation } from "@dwl/gamecall-engine";
import { describe, expect, it } from "vitest";
import {
  choseText,
  ENOUGH,
  find,
  loosenedText,
  matchFor,
  matchText,
  pastText,
  recorded,
  resultText,
  similar,
  STEPS,
  tally,
  unpack,
  workedText,
  type Past,
  type Step,
} from "./similar";

const DATA = "../../data/nfl/gamecall/similar";
const load = (name: string) =>
  unpack(new Uint8Array(gunzipSync(readFileSync(`${DATA}/${name}.bin.gz`))).buffer);
const files = { recent: load("recent"), older: load("older"), tries: load("tries") };
const at = (c: Partial<Situation>): Situation => ({ ...DEFAULT, ...c });

interface Search {
  try: boolean;
  since: number;
  margin: [number, number];
  elapsed: [number, number];
  yards_to_goal?: [number, number];
  yards_to_go?: [number, number];
  plays: number;
  choices: Record<string, [number, number]>;
}
const checks = JSON.parse(readFileSync(`${DATA}/checks.json`, "utf8")) as {
  seasons: Record<keyof typeof files, Record<string, number>>;
  searches: Search[];
};

/** A play in the default spot: KC, tied, 4th and 2 at the 42, 8:30 left in the 4th. */
const play = (c: Partial<Past> = {}, season = 2024): Past => ({
  game: {
    id: `${season}_05_BUF_KC`,
    season,
    week: 5,
    playoffs: false,
    neutral: false,
    away: "BUF",
    home: "KC",
  },
  call: 1,
  elapsed: 3090,
  home: true,
  score: [20, 20],
  toGoal: 42,
  toGo: 2,
  result: { choice: "go", outcome: "first_down", success: true, fake: false, scoredOn: false },
  ...c,
});
const many = (n: number, c: Partial<Past> = {}, season?: number) =>
  Array.from({ length: n }, () => play(c, season));

describe("the packed plays", () => {
  it.each(["recent", "older", "tries"] as const)("%s has the table's count a season", (name) => {
    const seasons: Record<string, number> = {};
    for (const p of files[name]) seasons[p.game.season] = (seasons[p.game.season] ?? 0) + 1;
    expect(seasons).toEqual(checks.seasons[name]);
  });

  it("counts what the table counts, choice by choice", () => {
    for (const c of checks.searches) {
      const pool = c.try ? files.tries : [...files.recent, ...files.older];
      const found = find(pool, {
        since: c.since,
        margin: c.margin,
        elapsed: c.elapsed,
        toGoal: c.yards_to_goal,
        toGo: c.yards_to_go,
      });
      expect(found).toHaveLength(c.plays);
      const got = tally(found).map((t) => [t.choice, [t.n, t.worked ?? 0]]);
      expect(Object.fromEntries(got)).toEqual(c.choices);
    }
  });
});

describe("matching", () => {
  it("is only for choices on record", () => {
    expect([4, "try", 1, 3, "kickoff"].map((m) => recorded(at({ moment: m as 4 })))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it("starts close: distance, spot, score and time", () => {
    expect(matchFor(at({}))).toEqual({
      since: 2018,
      margin: [0, 0],
      elapsed: [2700, 3299],
      toGoal: [37, 47],
      toGo: [2, 2],
    });
  });

  it.each([
    ["the yard line", { toGoal: 48 }],
    ["the distance", { toGo: 3 }],
    ["the score", { score: [20, 23] as [number, number] }],
    ["the time", { elapsed: 3300 }],
  ])("leaves out a play that differs on %s", (_, c) => {
    expect(find([play(), play(c)], matchFor(at({})))).toHaveLength(1);
  });

  it("takes the side of the team with the ball", () => {
    const away = at({ ball: "away", score: { home: 20, away: 17 } });
    expect(matchFor(away).margin).toEqual([-3, -1]);
  });

  it("starts a try from the exact score, since the extra point moved back", () => {
    const m = matchFor(at({ moment: "try", score: { home: 18, away: 20 } }));
    expect(m).toMatchObject({ since: 2015, margin: [-2, -2] });
    expect(m.toGoal).toBeUndefined();
  });

  it("covers every possible spot, and loosening never drops a play", () => {
    const inside = (a: readonly number[], b: readonly number[]) => a[0]! >= b[0]! && a[1]! <= b[1]!;
    for (const moment of [4, "try"] as const)
      for (const quarter of [1, 2, 3, 4] as const)
        for (const clock of [1, 119, 120, 121, 299, 300, 301, 899])
          for (const home of [0, 3, 13, 19, 20, 21, 23, 28, 40, 60])
            for (const [yardsToGo, yardsToGoal] of [
              [1, 1],
              [2, 45],
              [5, 5],
              [9, 98],
              [15, 60],
              [30, 90],
            ] as const) {
              const [minutes, seconds] = [Math.floor(clock / 60), clock % 60];
              const s = at({
                moment,
                quarter,
                minutes,
                seconds,
                yardsToGo,
                yardsToGoal,
                score: { home, away: 20 },
              });
              const steps = STEPS[moment === "try" ? "try" : "fourth"];
              for (let i = 0; i < steps.length; i++) {
                const [a, b] = [matchFor(s, steps.slice(0, i)), matchFor(s, steps.slice(0, i + 1))];
                expect(b.since).toBeLessThanOrEqual(a.since);
                for (const k of ["margin", "elapsed", "toGoal", "toGo"] as const)
                  if (a[k]) expect(inside(a[k], b[k]!)).toBe(true);
              }
              expect(matchText(matchFor(s, steps))).not.toMatch(/undefined|NaN/);
              expect(matchText(matchFor(s))).not.toMatch(/undefined|NaN/);
            }
  });
});

describe("widening", () => {
  const run = (plays: Past[], older: Past[] | null = []) => {
    const got = similar(at({}), plays, older);
    if (got === "older") throw new Error("asked for older plays");
    return got;
  };

  it("stays put with enough plays", () => {
    const got = run([...many(ENOUGH), ...many(5, { toGo: 3 })]);
    expect(got).toMatchObject({ loosened: [], few: false });
    expect(got.plays).toHaveLength(ENOUGH);
    expect(loosenedText(got)).toBeNull();
  });

  it("goes one step at a time and stops as soon as there are enough", () => {
    const near = many(ENOUGH - 1);
    const spot = play({ toGoal: 50 });
    const distance = play({ toGo: 3 });
    expect(run([...near, spot, distance]).loosened).toEqual(["spot"]);
    const got = run([...near, distance]);
    expect(got.loosened).toEqual(["spot", "distance"]);
    expect(loosenedText(got)).toBe(
      "Too few plays were a close match, so we loosened the yard line and the distance.",
    );
  });

  it("asks for older seasons only when it gets that far", () => {
    expect(similar(at({}), many(ENOUGH), null)).not.toBe("older");
    expect(similar(at({}), many(3), null)).toBe("older");
    const got = run(many(3), many(ENOUGH, {}, 2005));
    expect(got.loosened).toEqual(["spot", "distance", "seasons"]);
    expect(got.match.since).toBe(1999);
  });

  it("says when there are still too few", () => {
    const got = run(many(3));
    expect(got.loosened).toEqual<Step[]>(STEPS.fourth);
    expect(got).toMatchObject({ few: true });
    expect(run([]).plays).toEqual([]);
  });

  it("doesn't claim to loosen what stayed the same", () => {
    const tied = similar(at({ moment: "try" }), [], null);
    expect(tied).toMatchObject({ loosened: ["time"], few: true });
  });

  it("puts the closest play first", () => {
    const [a, b, c] = [play({ toGoal: 37 }), play(), play({}, 2018)];
    expect(run([a, c, b, ...many(ENOUGH, { toGoal: 47 })]).plays[0]).toBe(b);
  });

  it("finds enough for ordinary spots in the real data", () => {
    for (const yardsToGoal of [3, 20, 35, 45, 60, 75])
      for (const [quarter, minutes] of [
        [1, 5],
        [2, 6],
        [3, 7],
        [4, 9],
      ] as const)
        for (const home of [13, 17, 20, 24, 30]) {
          const s = at({
            yardsToGoal,
            quarter,
            minutes,
            yardsToGo: Math.min(4, yardsToGoal),
            score: { home, away: 20 },
          });
          expect(similar(s, files.recent, files.older)).toMatchObject({ few: false });
        }
  });
});

describe("in words", () => {
  it("says what was matched", () => {
    expect(matchText(matchFor(at({})))).toBe(
      "4th and 2, the opponent's 47 to the opponent's 37, tied, in the 4th quarter with over 5 minutes left, since 2018.",
    );
  });

  it("says what coaches chose and how it went", () => {
    const punt: Past["result"] = {
      choice: "punt",
      outcome: "punted",
      success: null,
      fake: false,
      scoredOn: false,
    };
    const short = { ...play().result, outcome: "turnover_on_downs", success: false };
    const plays = [...many(9), ...many(3, { result: short }), ...many(2, { result: punt })];
    const [go, punts] = tally(plays);
    expect(choseText(tally(plays), plays.length)).toBe(
      "Coaches mostly went for it: 12 of 14 (86%).",
    );
    expect(workedText(go!)).toBe("Got the first down or scored 9 of 12 (75%)");
    expect(workedText(punts!)).toBe("None blocked, none returned for a score");
    // A percentage of a few plays would look surer than it is.
    expect(workedText(tally(many(3))[0]!)).toBe("Got the first down or scored 3 of 3");
  });

  it("tells a play in our own words", () => {
    const fake = { ...play().result, fake: true };
    expect(pastText(play({ score: [17, 20], elapsed: 3348 }))).toBe(
      "4th and 2 at the opponent's 42, down 17–20, 4:12 left in the 4th",
    );
    expect(resultText(play({ result: fake }))).toBe(
      "KC went for it and got the first down on a fake kick",
    );
  });
});
