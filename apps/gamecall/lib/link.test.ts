/** A link opens the situation it was made from, or says why it can't. */
import { describe, expect, it } from "vitest";
import { DEFAULT, problems, type Situation } from "@dwl/gamecall-engine";
import { BROKEN, readLink, toLink, UPDATED } from "./link";
import { opened } from "./opened";

const query = (link: string) => new URLSearchParams(link.split("?")[1]);
const change = (link: string, key: string, value: string | null) => {
  const q = query(link);
  if (value === null) q.delete(key);
  else q.set(key, value);
  return readLink(q);
};
const at = (c: Partial<Situation>): Situation => ({ ...DEFAULT, ...c });

/** Between them, every input away from its default. */
const STATES: [string, Situation][] = [
  ["the default", DEFAULT],
  [
    "everything changed",
    {
      moment: 3,
      team: { home: { code: "OAK", year: 2007 }, away: { code: "NE", year: 2016 } },
      score: { home: 0, away: 31 },
      timeouts: { home: 0, away: 2 },
      ball: "away",
      quarter: 2,
      firstDrive: true,
      minutes: 0,
      seconds: 7,
      yardsToGoal: 88,
      yardsToGo: 17,
      secondHalfKick: "away",
      neutral: true,
      roof: "dome",
      spread: -6.5,
    },
  ],
  ["overtime, first possession", at({ quarter: 5, timeouts: { home: 2, away: 1 } })],
  ["overtime, next score wins", at({ quarter: 5, firstDrive: false })],
  ["overtime, answering", at({ quarter: 5, score: { home: 20, away: 27 } })],
  ["a pick'em the reader set", at({ spread: 0 })],
  ["a try", at({ moment: "try", score: { home: 6, away: 9 }, roof: "closed" })],
  ["a kickoff", at({ moment: "kickoff", quarter: 3, minutes: 15, seconds: 0, roof: "open" })],
  [
    "a team against its past",
    at({ team: { home: { code: "NE", year: 2007 }, away: { code: "NE", year: 2016 } } }),
  ],
];

describe("share links", () => {
  it.each(STATES)("survive a round trip: %s", (_, s) => {
    expect(readLink(query(toLink(s)))).toEqual({ situation: s, note: null, broken: false });
  });

  it("from before overtime was added still open, and carry nothing new", () => {
    expect(toLink(DEFAULT)).toContain("&q=4&clock=8-30&");
    expect(toLink(DEFAULT)).not.toContain("drive=");
    const extra = toLink(at({ quarter: 5 }));
    expect(change(extra, "drive", null)).toEqual(BROKEN);
    expect(change(extra, "drive", "third")).toEqual(BROKEN);
  });

  it("say so when the model has changed, and still open", () => {
    const old = change(toLink(DEFAULT), "v", "0_000000_3_44");
    expect(old).toEqual({ situation: DEFAULT, note: UPDATED, broken: false });
  });

  it.each([
    ["away", "XYZ-2026-20-3"],
    ["away", "BUF-1950-20-3"],
    ["away", "BUF-constructor-20-3"],
    ["away", "KC-2026-20-3"],
    ["home", "KC-2026-20-4"],
    ["home", "KC-2026--3"],
    ["home", "KC-2026-20-3-9"],
    ["ball", "both"],
    ["down", "5"],
    ["togo", "2.5"],
    ["spot", "0"],
    ["spot", "1e1"],
    ["q", "5"],
    ["clock", "8-75"],
    ["clock", "99-00"],
    ["roof", "glass"],
    ["line", "-31"],
    ["line", "NaN"],
    ["site", null],
    ["half", null],
  ])("that are damaged open a fresh board: %s=%s", (key, value) => {
    expect(change(toLink(DEFAULT), key, value)).toEqual(BROKEN);
  });

  it("open a situation that can't happen, for the page to explain", () => {
    const { situation, broken } = change(toLink(at({ yardsToGoal: 5 })), "togo", "10");
    expect(broken).toBe(false);
    expect(problems(situation).join()).toMatch(/goal line is only 5 yards away/);
  });
});

describe("links to a past play", () => {
  const play = (play: string) => opened(Promise.resolve({ play }));
  it("open that play, which can then be shared", async () => {
    const { situation, note } = await play("2014_20_GB_SEA.151");
    expect(note).toBeNull();
    expect(situation.team).toEqual({
      home: { code: "SEA", year: 2014 },
      away: { code: "GB", year: 2014 },
    });
    expect(readLink(query(toLink(situation))).situation).toEqual(situation);
  });
  it("say so when there's no such play", async () => {
    for (const bad of ["", "2014_20_GB_SEA", "2014_20_GB_SEA.9999", "../../x.1", "1990_01_A_B.1"])
      expect(await play(bad)).toEqual(BROKEN);
  });
});
