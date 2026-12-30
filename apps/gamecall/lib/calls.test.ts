import { describe, expect, it } from "vitest";
import { callList } from "./call-files";
import { picked, readPick, result, title, toQuery, verdict } from "./calls";

const costly = callList("costly");
const smart = callList("smart");

describe("the best and worst calls", () => {
  it("puts the biggest gap first", () => {
    for (const list of [costly, smart])
      expect(list.every((c, i) => i === 0 || list[i - 1]!.gap >= c.gap)).toBe(true);
  });
  it("says which option was better, from the numbers", () => {
    expect(costly.every((c) => verdict(c).endsWith("better."))).toBe(true);
    expect(smart.every((c) => verdict(c).includes("estimates that was"))).toBe(true);
  });
  it("keeps the result out of the verdict", () => {
    for (const c of [...costly.slice(0, 200), ...smart.slice(0, 200)]) {
      expect(verdict(c)).not.toMatch(/won|lost|made it|missed/);
      expect(result(c)).toMatch(/won|lost|tied/);
    }
  });
  it("reads back the list a link holds, and survives a damaged one", () => {
    const pick = { list: "smart", season: 2015, team: "DET", playoffs: true } as const;
    expect(readPick(new URLSearchParams(toQuery(pick)))).toEqual(pick);
    const all = { list: "costly", season: null, team: "", playoffs: false };
    expect(readPick(new URLSearchParams("list=x&season=abc&team=<b>"))).toEqual(all);
  });
  it("filters by season, team and playoffs", () => {
    const pick = { list: "costly", season: null, team: "KC", playoffs: true } as const;
    const found = picked(costly, pick);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((c) => c.team === "KC" && c.playoffs)).toBe(true);
    expect(title(pick)).toBe("The costliest KC calls in the playoffs since 1999");
  });
});
