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
  parseDigits,
  pickTeam,
  played,
  playedTo,
  problems,
  roofs,
  setMoment,
  setNeutral,
  setQuarter,
  situationText,
  toFourth,
  type Situation,
} from "./situation";
import { jointRanges, marginFor, summarize } from "./summary";
import { inYear, pregame, yearsOf, type League } from "./teams";
import { warningFor } from "./warning";
import type { Answer, Fourth, Values } from "./fourth";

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
    [
      "points before the opening kickoff",
      { quarter: 1, minutes: 15, seconds: 0, moment: 1 },
      /nobody/,
    ],
    [
      "a kickoff nobody scored for",
      { moment: "kickoff", score: { home: 0, away: 0 } },
      /follows a score/,
    ],
    ["a try from 1 point", { moment: "try", score: { home: 7, away: 0 } }, /can't have 7/],
    ["one team", { team: { home: now("KC"), away: now("KC") } }, /itself/],
  ])("refuses: %s", (_, change, why) => {
    expect(problems(at(change)).join(" ")).toMatch(why);
  });
  // NFL rule 16: ten minutes, two timeouts, a drive each, then the next score wins.
  it.each<[string, Partial<Situation>, RegExp | null]>([
    ["level", {}, null],
    ["answering a touchdown", { score: { home: 20, away: 27 } }, null],
    ["the first team's try", { moment: "try", score: { home: 26, away: 20 } }, null],
    ["an answering try, down 8", { moment: "try", score: { home: 26, away: 28 } }, null],
    ["a try too far behind", { moment: "try", score: { home: 24, away: 27 } }, /level or behind/],
    ["ahead", { score: { home: 23, away: 20 } }, /would end overtime/],
    ["down 10", { score: { home: 20, away: 30 } }, /would end overtime/],
    ["a first down", { moment: 1 }, /covers fourth downs/],
    ["11 minutes left", { minutes: 11 }, /10 minutes/],
    ["the opening kick", { minutes: 10, seconds: 0 }, /kickoff/],
    ["three timeouts", { timeouts: { home: 3, away: 2 } }, /2 timeouts/],
  ])("knows overtime: %s", (_, change, why) => {
    const all = problems({ ...setQuarter(DEFAULT, 5), ...change }).join(" ");
    if (why) expect(all).toMatch(why);
    else expect(all).toBe("");
  });
  it("turns any board into an overtime that can happen", () => {
    const boards: Partial<Situation>[] = [
      { quarter: 1, minutes: 15, seconds: 0, moment: "kickoff", score: { home: 0, away: 0 } },
      { moment: "try", score: { home: 31, away: 2 } },
      { moment: 2, score: { home: 13, away: 30 } },
      { score: { home: 17, away: 20 }, minutes: 2 },
    ];
    for (const board of boards) expect(problems(setQuarter(at(board), 5))).toEqual([]);
    expect(setQuarter(at(boards[3]!), 5).score).toEqual({ home: 17, away: 20 });
  });
  it("counts the touchdown when overtime moves on to the try, and takes it back", () => {
    const level = setQuarter(DEFAULT, 5);
    const scored = setMoment(level, "try");
    expect([scored.score.home, problems(scored)]).toEqual([26, []]);
    expect(setMoment(scored, 4)).toEqual(level);
    // Down 3, or once the next score wins, a touchdown is the end.
    const over = { ...level, score: { home: 17, away: 20 } };
    expect(problems(setMoment(over, "try")).join()).toMatch(/isn't over/);
    expect(problems(setMoment({ ...level, firstDrive: false }, "try")).join()).toMatch(/no try/);
  });
  it("uses the overtime margins and labels the test found", () => {
    const { margins, labels } = JSON.parse(
      readFileSync(
        new URL("../../../docs/evals/nfl-overtime-ranges.json", import.meta.url),
        "utf8",
      ),
    );
    const at = { quarter: 5, secondsLeft: 300, scoreDiff: 0 } as const;
    const cases = {
      next_score_wins: { ...at, moment: 4, possession: 3 },
      field_goal_counts: { ...at, moment: 4, possession: 1 },
      touchdown_needed: { ...at, moment: 4, possession: 2, scoreDiff: -7 },
    } as const;
    for (const [part, s] of Object.entries(cases)) {
      expect(marginFor(s)).toEqual({ win: margins.win[part], gap: margins.gap[part] });
      expect(warningFor(s as unknown as Fourth) === null).toBe(labels[part]);
    }
    expect(marginFor({ ...cases.field_goal_counts, moment: "try" }).gap).toBe(
      margins.gap.touchdown_needed,
    );
  });
  it("warns in overtime until the next score wins, except on tries the rules settle", () => {
    const warned = (c: Partial<Situation>) =>
      warningFor(toFourth({ ...setQuarter(DEFAULT, 5), ...c }, league)) !== null;
    expect([warned({}), warned({ firstDrive: false })]).toEqual([true, false]);
    const tryAt = (home: number) => warned({ moment: "try", score: { home, away: 28 } });
    expect([34, 27, 28, 26].map(tryAt)).toEqual([true, true, false, false]);
  });
  it("knows which possession overtime is on", () => {
    const now = (c: Partial<Situation>) =>
      toFourth({ ...setQuarter(DEFAULT, 5), ...c }, league).possession;
    expect(now({})).toBe(1);
    expect(now({ firstDrive: false })).toBe(3);
    expect(now({ firstDrive: false, score: { home: 20, away: 23 } })).toBe(2);
    expect(now({ moment: "try", score: { home: 26, away: 20 } })).toBe(1);
    expect(now({ moment: "try", score: { home: 26, away: 28 } })).toBe(2);
    expect(toFourth(DEFAULT, league)).not.toHaveProperty("possession");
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
      a.values[k] == null ? null : a.values[k] + shared * t + (noise[k] ?? 0) * t;
    return { go: move("go"), field_goal: move("field_goal"), punt: move("punt") };
  });

const NO_MARGIN = { win: 0, gap: 0 };

describe("the answer", () => {
  it("leaves 5% of the chance on each side of a range, counting by order", () => {
    // Of 39 draws, 2 in 40 of the chance is below the 2nd and 2 in 40 above the 38th.
    const thirtyNine = Array.from({ length: 39 }, (_, i) => i + 1);
    const [[low, high]] = jointRanges([thirtyNine]) as [[number, number]];
    expect([low, high]).toEqual([expect.closeTo(2), expect.closeTo(38)]);
    // With 50 the ends fall between the 2nd and 3rd, and never past the last draw with 4.
    const fifty = Array.from({ length: 50 }, (_, i) => i + 1);
    expect(jointRanges([fifty])[0]![0]).toBeCloseTo(2.55);
    expect(jointRanges([[3, 1, 2, 4]])[0]).toEqual([1, 4]);
  });
  it("widens two gaps until both hold together", () => {
    const up = Array.from({ length: 39 }, (_, i) => i + 1);
    // The same draws in another order: each misses on its own days, so together they miss more.
    const mixed = up.map((_, i) => ((i * 7) % 39) + 1);
    const [first, second] = jointRanges([up, mixed]);
    expect(first![0]).toBeLessThan(2);
    expect(second![0]).toBeCloseTo(first![0]);
    expect(first![0]).toBeGreaterThanOrEqual(1);
    // Two copies of one gap are no harder to hold than one.
    expect(jointRanges([up, up])[0]![0]).toBeCloseTo(2);
  });
  it("compares options within a draw, so shared movement cancels", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, {}, 0.1), NO_MARGIN);
    const go = s.rows.find((r) => r.action === "go")!;
    expect(go.winRange![1] - go.winRange![0]).toBeGreaterThan(0.15);
    expect(go.gapRange![0]).toBeCloseTo(0.03);
    expect(go.gapRange![1]).toBeCloseTo(0.03);
    expect(s.close).toEqual([]);
    expect(s.label).toBe("clear");
    expect(s.headline).toBe("Clear call: go for it.");
  });
  it("sets the best against the runner-up and the rest against the best", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, {}), NO_MARGIN);
    expect(s.rows.map((r) => [r.action, r.versus, Math.round(r.gap * 1000)])).toEqual([
      ["go", "field_goal", 30],
      ["field_goal", "go", -30],
      ["punt", "go", -100],
    ]);
  });
  it("calls it close when a gap's range includes zero, and says what's out", () => {
    const a = answer(0.5, 0.47, 0.4);
    const s = summarize(a, spread(a, { field_goal: 0.05 }), NO_MARGIN);
    expect(s.close).toEqual(["field_goal"]);
    expect(s.label).toBe("close");
    expect(s.headline).toBe("Close call: go for it or kick the field goal.");
    expect(s.detail).toBe("Punting is out. It wins about 10.0 fewer games in 100 like this one.");
    const b = answer(0.5, 0.499, 0.49);
    expect(summarize(b, spread(b, {}), NO_MARGIN).detail).toBe(
      "Punting is out. It wins about 1.0 fewer game in 100 like this one.",
    );
  });
  it("calls a gap under half a point close, however sure", () => {
    const a = answer(0.5, 0.496, 0.3);
    expect(summarize(a, spread(a, {}), NO_MARGIN).close).toEqual(["field_goal"]);
  });
  it("names no pick when everything is close", () => {
    const a = answer(0.5, 0.499, 0.498);
    expect(summarize(a, spread(a, {}), NO_MARGIN).headline).toBe(
      "Too close to call: all three options.",
    );
  });
  it("leaves out a kick that isn't offered", () => {
    const a = answer(0.4, null, 0.45);
    const s = summarize(a, spread(a, {}), NO_MARGIN);
    expect(s.rows.map((r) => r.action)).toEqual(["punt", "go"]);
    expect(s.headline).toBe("Clear call: punt.");
  });
  it("doesn't call anything before the ranges are in", () => {
    const s = summarize(answer(0.5, 0.4, 0.3), null, NO_MARGIN);
    expect(s.rows[0]!.gapRange).toBeNull();
    expect(s.headline).toMatch(/ahead/);
    expect(s.label).toBeNull();
  });
  it("counts how often each option comes out best, without letting it set the label", () => {
    const a = answer(0.5, 0.49, 0.3);
    // The field goal swings from 4 points below its value to 4 above: ahead in 19 of 50.
    const s = summarize(a, spread(a, { field_goal: 0.04 }), NO_MARGIN);
    expect(s.rows.map((r) => r.best)).toEqual([31, 19, 0]);
    expect(s.label).toBe("close");
  });
  it("backs off its pick when the situation has a warning", () => {
    const a = answer(0.4, null, 0.45);
    expect(summarize(a, spread(a, {}), NO_MARGIN, true)).toMatchObject({
      label: null,
      headline: expect.stringMatching(/leans toward.*punt.*don't rely/i),
    });
  });
  it("adds room for model error, less as a game is decided", () => {
    const margin = { win: 2, gap: 4 };
    const even = answer(0.5, 0.47, 0.4);
    const s = summarize(even, spread(even, {}), margin);
    expect(s.rows[1]!.gapRange).toEqual([expect.closeTo(-0.07), expect.closeTo(0.01)]);
    expect(s.rows[0]!.winRange).toEqual([expect.closeTo(0.48), expect.closeTo(0.52)]);
    expect(s.close).toEqual(["field_goal"]);
    // The widest an option at 91% can be off is 2 x sqrt(0.91 x 0.09) = 0.57 of that.
    const won = answer(0.95, 0.92, 0.91);
    expect(summarize(won, spread(won, {}), margin).label).toBe("clear");
    const sure = answer(0.999, 0.99, 0.98);
    expect(summarize(sure, spread(sure, {}), { win: 6, gap: 6 }).rows[0]!.winRange![1]).toBe(1);
  });
  it("allows for more model error late, most of all in one-score games", () => {
    // Set and checked in docs/evals/nfl-range-coverage-v0.md.
    const at = (quarter: 3 | 4, secondsLeft: number, scoreDiff: number) =>
      marginFor({ moment: 4, quarter, secondsLeft, scoreDiff });
    expect(at(3, 100, 0)).toEqual({ win: 1.3, gap: 0.5 });
    expect(at(4, 301, 0)).toEqual({ win: 1.5, gap: 1.2 });
    expect(at(4, 300, -9)).toEqual({ win: 1.5, gap: 1.2 });
    expect(at(4, 300, -8)).toEqual({ win: 5.9, gap: 6.7 });
  });
  it("looks for flips only where the call is clear, going by the widened ranges", () => {
    const a = answer(0.5, 0.47, 0.4);
    const [refits, late] = [spread(a, {}), { win: 5.9, gap: 6.7 }];
    expect(summarize(a, refits, NO_MARGIN)).toMatchObject({ label: "clear", canFlip: true });
    // The same refits, late in a one-score game: the margin makes it close, so nothing to flip.
    expect(summarize(a, refits, late)).toMatchObject({ label: "close", canFlip: false });
    expect(summarize(a, refits, NO_MARGIN, true)).toMatchObject({ label: null, canFlip: false });
    const kickoff: Answer = { success: {}, values: { deep: 0.5, onside: 0.3 } };
    for (const draws of [null, spread(kickoff, {})])
      expect(summarize(kickoff, draws, NO_MARGIN).canFlip).toBe(false);
    // Until the ranges are in it might be clear, so the last list can stay in place.
    expect(summarize(a, null, NO_MARGIN).canFlip).toBe(true);
    expect(summarize(a, null, NO_MARGIN, true).canFlip).toBe(false);
  });
  it("gives kickoffs no label, since their ranges weren't tested", () => {
    const a: Answer = { success: {}, values: { deep: 0.5, onside: 0.3 } };
    expect(summarize(a, spread(a, {}), NO_MARGIN).label).toBeNull();
  });
});

describe("late one-score games (docs/evals/nfl-late-final-v0.md)", () => {
  const by = (margin: number) => ({ home: 20 + margin, away: 20 });
  const state = (change: Partial<Situation>) =>
    toFourth(at({ quarter: 4, minutes: 0, seconds: 48, score: by(-2), ...change }), league);
  const late = (change: Partial<Situation>) => warningFor(state(change));
  it("gives fourth downs a label from 1:30, unless the team needs a touchdown", () => {
    for (const lead of [8, 3, 0, -1, -3]) expect(late({ score: by(lead) })).toBeNull();
    for (const lead of [-4, -8])
      expect(late({ score: by(lead) })?.reasons.join(" ")).toMatch(/down 4 to 8/);
    expect(late({ minutes: 1, seconds: 30 })).toBeNull();
    expect(late({ minutes: 1, seconds: 31 })?.reasons.join(" ")).toMatch(/punt/);
  });
  it("uses the margins the test set", () => {
    const margin = (lead: number, change: Partial<Situation> = {}) =>
      marginFor(state({ score: by(lead), ...change }));
    expect(margin(0)).toEqual({ win: 3.3, gap: 4.8 });
    expect(margin(-3)).toEqual({ win: 5.1, gap: 5.7 });
    // Everything still warned about keeps the wider ones.
    for (const s of [margin(-4), margin(0, { minutes: 1, seconds: 31 }), margin(0, { moment: 1 })])
      expect(s).toEqual({ win: 5.9, gap: 6.7 });
  });
  it("still warns on tries, kickoffs and earlier downs", () => {
    expect(late({ moment: "try" })?.reasons.join(" ")).toMatch(/tries/);
    for (const moment of ["kickoff", 1] as const)
      expect(late({ moment })?.reasons.join(" ")).toMatch(/tested/);
  });
  it("starts at 2:15 and stops past one score", () => {
    expect(late({ minutes: 2, seconds: 15 })?.reasons.join(" ")).toMatch(/two-minute warning/);
    expect(late({ minutes: 2, seconds: 0 })?.reasons.join(" ")).not.toMatch(/two-minute warning/);
    expect(late({ minutes: 2, seconds: 16 })).toBeNull();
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
    expect(parseDigits("830")).toEqual({ minutes: 8, seconds: 30 });
    expect(parseDigits("8")).toEqual({ minutes: 8, seconds: 0 });
    expect(parseDigits("1205")).toEqual({ minutes: 12, seconds: 5 });
    expect(parseDigits("8:30")).toBeNull();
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
