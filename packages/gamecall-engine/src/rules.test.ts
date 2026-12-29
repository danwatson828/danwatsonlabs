/** What the page may say: which situations it refuses, how it words an answer, when it warns. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DEFAULT,
  label,
  line,
  moveBall,
  moveLine,
  parseClock,
  pickTeam,
  played,
  playedTo,
  problems,
  roofs,
  setNeutral,
  situationText,
  toFourth,
  type Situation,
} from "./situation";
import { density, quantile, summarize } from "./summary";
import { inYear, pregame, yearsOf, type League } from "./teams";
import { lateWarning } from "./warning";
import type { Answer, Values } from "./fourth";

const league = JSON.parse(
  readFileSync(new URL("../../../data/nfl/gamecall/teams.json", import.meta.url), "utf8"),
) as League;
const now = (code: string) => ({ code, year: 2026 });
const at = (change: Partial<Situation>): Situation => ({ ...DEFAULT, ...change });

describe("impossible situations", () => {
  it("accepts the default, and ordinary ones", () => {
    expect(problems(DEFAULT)).toEqual([]);
    expect(problems(at({ quarter: 4, minutes: 0, seconds: 1 }))).toEqual([]);
    expect(problems(at({ yardsToGoal: 5, yardsToGo: 5 }))).toEqual([]);
    expect(problems(at({ quarter: 2, minutes: 15, seconds: 0 }))).toEqual([]);
  });
  it.each<[string, Partial<Situation>, RegExp]>([
    ["past the goal line", { yardsToGoal: 5, yardsToGo: 10 }, /goal line is only 5 yards away/],
    ["quarter over", { minutes: 0, seconds: 0 }, /0:00/],
    ["too long a quarter", { minutes: 15, seconds: 1 }, /15 minutes/],
    ["not a time", { minutes: 3, seconds: 75 }, /0 to 59/],
    ["blank clock", { minutes: Number.NaN }, /clock/i],
    // NFL rule 7: a new series starts at the 1 or farther out, with ten yards to gain.
    ["line to gain too far back", { yardsToGoal: 95, yardsToGo: 1 }, /own 11/],
    ["opening snap", { quarter: 1, minutes: 15, seconds: 0 }, /kickoff/],
    ["opening snap, second half", { quarter: 3, minutes: 15, seconds: 0 }, /kickoff/],
    ["timeouts", { timeouts: { home: 4, away: 3 } }, /timeouts/],
    ["one point", { score: { home: 1, away: 7 } }, /KC can't have 1 point/],
    ["one team", { team: { home: now("KC"), away: now("KC") } }, /itself/],
  ])("refuses: %s", (_, change, why) => {
    expect(problems(at(change)).join(" ")).toMatch(why);
  });
  it("allows fourth and long backed up to the goal line", () => {
    expect(problems(at({ yardsToGoal: 99, yardsToGo: 10 }))).toEqual([]);
    expect(problems(at({ yardsToGoal: 99, yardsToGo: 9 }))).not.toEqual([]);
  });
  it("counts the clock over the half and drops the kickoff question after halftime", () => {
    const first = toFourth(
      at({ quarter: 1, minutes: 5, seconds: 30, secondHalfKick: "home" }),
      league,
    );
    expect([first.secondsLeft, first.receivesSecondHalf]).toEqual([1230, true]);
    const last = toFourth(
      at({ quarter: 4, minutes: 5, seconds: 30, secondHalfKick: "home" }),
      league,
    );
    expect([last.secondsLeft, last.receivesSecondHalf]).toEqual([330, null]);
  });
});

const answer = (go: number, field_goal: number | null, punt: number): Answer => ({
  values: { go, field_goal, punt },
  success: { go: 0.6, field_goal: field_goal === null ? null : 0.8, punt: null },
});
/** Fifty draws where each option moves around its value by up to `noise`, together or apart. */
const spread = (a: Answer, noise: Partial<Record<keyof Values, number>>, shared = 0): Values[] =>
  Array.from({ length: 50 }, (_, i) => {
    const t = (2 * i) / 49 - 1;
    const move = (k: keyof Values) =>
      a.values[k] === null ? null : a.values[k] + shared * t + (noise[k] ?? 0) * t;
    return { go: move("go"), field_goal: move("field_goal"), punt: move("punt") };
  });

describe("the answer", () => {
  it("reads a range the way numpy does", () => {
    expect(quantile([3, 1, 2, 4], 0.05)).toBeCloseTo(1.15);
    expect(quantile([3, 1, 2, 4], 0.95)).toBeCloseTo(3.85);
  });
  it("compares options within a draw, so shared movement cancels", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, {}, 0.1));
    const go = s.rows.find((r) => r.action === "go")!;
    expect(go.winRange![1] - go.winRange![0]).toBeGreaterThan(0.15);
    expect(go.gapRange![0]).toBeCloseTo(0.03);
    expect(go.gapRange![1]).toBeCloseTo(0.03);
    expect(s.close).toEqual([]);
    expect(s.headline).toMatch(/^Go for it\./);
  });
  it("sets the best against the runner-up and the rest against the best", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, {}));
    expect(s.rows.map((r) => [r.action, r.versus, Math.round(r.gap * 1000)])).toEqual([
      ["go", "field_goal", 30],
      ["field_goal", "go", -30],
      ["punt", "go", -100],
    ]);
  });
  it("won't separate options when the gap's range includes zero", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, { field_goal: 0.05 }));
    expect(s.close).toEqual(["field_goal"]);
    expect(s.headline).toMatch(/too close to separate/i);
    expect(s.headline).toMatch(/going for it/i);
    expect(s.headline).toMatch(/field goal/i);
    expect(s.detail).toMatch(/punt/i);
  });
  it("won't separate a gap under half a point, however sure", () => {
    const a = answer(0.5, 0.496, 0.3);
    expect(summarize(a, spread(a, {})).close).toEqual(["field_goal"]);
  });
  it("names no pick when everything is close", () => {
    const a = answer(0.5, 0.499, 0.498);
    expect(summarize(a, spread(a, {})).headline).toMatch(/all three/);
  });
  it("leaves out a kick that isn't offered", () => {
    const a = answer(0.4, null, 0.45);
    const s = summarize(a, spread(a, {}));
    expect(s.rows.map((r) => r.action)).toEqual(["punt", "go"]);
    expect(s.headline).toMatch(/^Punt\./);
  });
  it("doesn't call anything before the ranges are in", () => {
    const s = summarize(answer(0.5, 0.4, 0.3), null);
    expect(s.rows[0]!.gapRange).toBeNull();
    expect(s.headline).toMatch(/ahead/);
    expect(s.headline).not.toMatch(/^Go for it\./);
  });
  it("never uses the step 5 labels", () => {
    const a = answer(0.5, 0.47, 0.4);
    for (const noise of [0, 0.05, 0.2]) {
      const s = summarize(a, spread(a, { field_goal: noise, punt: noise }));
      expect(`${s.headline} ${s.detail}`).not.toMatch(/\bclear\b|\bclose:|\bclose call\b/i);
    }
  });
  it("backs off its pick when the situation has a warning", () => {
    const a = answer(0.4, null, 0.45);
    expect(summarize(a, spread(a, {}), true).headline).toMatch(/leans toward.*punt.*don't rely/i);
  });
});

describe("the late-game warning (docs/evals/nfl-win-probability-v0.md, Known limits)", () => {
  const by = (margin: number) => ({ home: 20 + margin, away: 20 });
  const late = (change: Partial<Situation>) =>
    lateWarning(
      toFourth(at({ quarter: 4, minutes: 0, seconds: 48, score: by(-2), ...change }), league),
    );
  it("covers down 2, own 35, 4th and 16, 0:48 left", () => {
    const w = late({ yardsToGoal: 65, yardsToGo: 16 });
    expect(w?.reasons.join(" ")).toMatch(/punt/i);
  });
  it("covers a trailing team far from scoring with seconds left", () => {
    const w = late({ seconds: 9, score: by(-1), yardsToGoal: 60, timeouts: { home: 0, away: 3 } });
    expect(w?.reasons.join(" ")).toMatch(/7%.*2%/);
  });
  it("covers the play before, which leaves under ten seconds", () => {
    expect(late({ seconds: 15 })?.reasons.join(" ")).toMatch(/7%.*2%/);
  });
  it("covers the leader's side of the same mistake, and ties", () => {
    expect(late({ score: by(3) })).not.toBeNull();
    expect(late({ score: by(0) })).not.toBeNull();
  });
  it("starts at two minutes and stops past one score", () => {
    expect(late({ minutes: 2, seconds: 0 })).not.toBeNull();
    expect(late({ minutes: 2, seconds: 1 })).toBeNull();
    expect(late({ score: by(-8) })).not.toBeNull();
    expect(late({ score: by(-9) })).toBeNull();
    expect(late({ score: by(9) })).toBeNull();
    expect(late({ quarter: 2 })).toBeNull();
  });
});

describe("setting it on the field and the scoreboard", () => {
  it("drags the ball without ever making an impossible fourth down", () => {
    for (let to = -3; to <= 103; to++)
      for (const yardsToGo of [1, 7, 25])
        expect(problems(moveBall(at({ yardsToGoal: 60, yardsToGo }), to))).toEqual([]);
    expect(moveBall(at({ yardsToGo: 8 }), 5).yardsToGo).toBe(5);
  });
  it("stops the first-down line at the goal line", () => {
    expect(moveLine(at({ yardsToGoal: 12 }), 30).yardsToGo).toBe(12);
    expect(moveLine(at({ yardsToGoal: 12 }), -4).yardsToGo).toBe(1);
  });
  it("swaps teams rather than letting one play itself", () => {
    expect(pickTeam(DEFAULT, "home", now("BUF"), league).team).toEqual({
      home: now("BUF"),
      away: now("KC"),
    });
  });
  it("offers only the roofs the home stadium has", () => {
    expect(roofs(DEFAULT, league)).toEqual(["outdoors"]);
    const detroit = pickTeam(DEFAULT, "home", now("DET"), league);
    expect([detroit.roof, roofs(detroit, league)]).toEqual(["dome", ["dome"]]);
    const dallas = pickTeam(DEFAULT, "home", now("DAL"), league);
    expect(new Set(roofs(dallas, league))).toEqual(new Set(["open", "closed"]));
    // The visitors' stadium doesn't matter, and a neutral site forgets the home one.
    expect(pickTeam(detroit, "away", now("KC"), league).roof).toBe("dome");
    const away = setNeutral({ ...dallas, roof: "open" }, true, league);
    expect(away.roof).toBe("outdoors");
    expect(roofs(dallas, league)).toContain(setNeutral(away, false, league).roof);
  });
  it("runs the whole game on one timeline", () => {
    for (const elapsed of [60, 899, 901, 1800, 2700, 3599]) {
      const s = playedTo(DEFAULT, elapsed);
      expect(problems(s)).toEqual([]);
      if (elapsed !== 1800) expect(played(s)).toBe(elapsed);
    }
    expect(playedTo(DEFAULT, 3590)).toMatchObject({ quarter: 4, minutes: 0, seconds: 10 });
  });
  it("reads a typed clock", () => {
    expect(parseClock("2:05")).toEqual({ minutes: 2, seconds: 5 });
    expect(parseClock(":09")).toEqual({ minutes: 0, seconds: 9 });
    expect(parseClock("soon")).toBeNull();
  });
  it("says it the way a scoreboard would", () => {
    expect(situationText(DEFAULT)).toBe(
      "KC tied 20–20, 4th and 2 at the BUF 42, 8:30 left in the 4th",
    );
    expect(situationText(at({ ball: "away", yardsToGoal: 80 }))).toMatch(/^BUF .* the BUF 20/);
  });
});

describe("real teams", () => {
  it("favors the better team, and the home team a little more", () => {
    const [best, ...rest] = [...league.seasons["2026"]!.teams].sort(
      (a, b) => b.strength - a.strength,
    );
    const worst = rest.at(-1)!;
    const home = pregame(league, now(best!.code), now(worst.code), false).spread;
    const neutral = pregame(league, now(best!.code), now(worst.code), true).spread;
    expect(neutral).toBeGreaterThan(7);
    expect(home).toBeGreaterThan(neutral);
  });
  it("follows a franchise through its moves", () => {
    expect(inYear(league, now("LV"), 2007)).toEqual({ code: "OAK", year: 2007 });
    expect(inYear(league, { code: "STL", year: 2001 }, 2026)).toEqual(now("LA"));
    expect(yearsOf(league, "HOU").at(-1)).toBe(2002);
  });
  it("lets a team play its own past, and says which is which", () => {
    const s = pickTeam(
      pickTeam(DEFAULT, "home", { code: "NE", year: 2007 }, league),
      "away",
      { code: "NE", year: 2016 },
      league,
    );
    expect(problems(s)).toEqual([]);
    expect([label(s, "home"), label(s, "away")]).toEqual(["NE ’07", "NE ’16"]);
    expect(label(DEFAULT, "home")).toBe("KC");
  });
  it("turns every input around with the ball", () => {
    const s = at({
      spread: 4,
      score: { home: 24, away: 17 },
      timeouts: { home: 3, away: 1 },
      quarter: 2,
    });
    expect(toFourth(s, league)).toMatchObject({
      favoredBy: 4,
      scoreDiff: 7,
      home: 1,
      timeouts: 3,
      opponentTimeouts: 1,
      receivesSecondHalf: true,
    });
    expect(toFourth({ ...s, ball: "away" }, league)).toMatchObject({
      favoredBy: -4,
      scoreDiff: -7,
      home: 0,
      timeouts: 1,
      opponentTimeouts: 3,
      receivesSecondHalf: false,
    });
  });
  it("uses the reader's spread over the usual one", () => {
    expect(line(at({ spread: -6 }), league).spread).toBe(-6);
    expect(line(DEFAULT, league)).toEqual(pregame(league, now("KC"), now("BUF"), false));
  });
});

it("draws a curve that peaks where the refits agree", () => {
  const xs = [0.4, 0.5, 0.6];
  expect(density([0.49, 0.5, 0.51], xs, 0.004)[1]).toBe(1);
  expect(density([0.5, 0.5, 0.5], xs, 0.004).every(Number.isFinite)).toBe(true);
});
