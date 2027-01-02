import { describe, expect, it } from "vitest";
import { playGame, whyFactors, winProbability, type ExportedProfile } from "@dwl/gameto11-engine";
import { fromExport } from "@dwl/gameto11-engine";
import jordan from "../../../data/gameto11/players/jordan.json";
import scalabrine from "../../../data/gameto11/players/scalabrine.json";
import { boxScore } from "./box";
import { fullName, matchupNames, shortName } from "./names";
import {
  firstBallLine,
  noEdgeLine,
  overlapLine,
  styleLine,
  takeaway,
  topFactors,
} from "./scorecard";
import { contrast, matchupKits } from "./colors";

const J = fromExport(jordan as unknown as ExportedProfile, "peak");
const S = fromExport(scalabrine as unknown as ExportedProfile, "peak");

describe("result words", () => {
  it("leads with the winner, the score and the odds", () => {
    const wp = winProbability(J, S, { games: 1_000, seed: 7 });
    const why = whyFactors(J, S, { games: 400, seed: 7 });
    const log = playGame(J, S, 42);
    const t = takeaway({ a: "Jordan", b: "Scalabrine" }, log.final, wp, why);
    expect(t.headline).toMatch(
      /^(Upset! )?(Jordan beats Scalabrine|Scalabrine beats Jordan) \d+–\d+/,
    );
    // He's just good: any edge that shows is an ordinary skill in his favor. This far ahead,
    // usually none does, and the words say why instead of leaving a blank.
    for (const f of topFactors(why)) expect(f.favors).toBe("b");
    expect(t.reason).toMatch(/difference|better at nearly everything/);
    // His name, like anyone's, but never a special factor.
    expect(t.reason).not.toMatch(/factor/i);
    expect(noEdgeLine(wp)).toMatch(/same player still wins/);
    expect(firstBallLine(wp)).toMatch(/ball first/);
  });

  it("a coin flip is never an upset", () => {
    const wp = winProbability(J, S, { games: 1_000, seed: 7 });
    const won = (pA: number) =>
      takeaway({ a: "Wilt", b: "Shaq" }, { winner: "a", score: [11, 2] }, { ...wp, pA }, null);
    expect(won(0.49)).toMatchObject({
      upset: false,
      headline: "Wilt beats Shaq 11–2, and would win 49 of 100.",
      reason: "A coin flip.",
    });
    expect(won(0.4).upset).toBe(true);
  });

  it("shows both sides of a close matchup", () => {
    // Wilt's three biggest edges alone would make a coin flip look like a blowout.
    const why = {
      p0: 0.49,
      pAll: 0.44,
      leftover: -0.07,
      effects: [
        { group: "handle" as const, effect: 0.15 },
        { group: "defense" as const, effect: 0.07 },
        { group: "signature" as const, effect: 0.07 },
        { group: "strength" as const, effect: -0.06 },
        { group: "finishing" as const, effect: -0.05 },
        { group: "clutch" as const, effect: -0.04 },
      ],
    };
    const names = { a: "Wilt", b: "Shaq" };
    expect(topFactors(why).map((f) => f.favors)).toEqual(["a", "a", "a", "b", "b"]);
    const wp = { ...winProbability(J, S, { games: 200, seed: 7 }), pA: 0.49 };
    expect(takeaway(names, { winner: "a", score: [11, 8] }, wp, why).reason).toBe(
      "A coin flip: Wilt has the edge in ball handling, Shaq in strength.",
    );
    expect(styleLine(names, why)).toMatch(/Shaq would win 56 of 100/);
    expect(styleLine(names, { ...why, pAll: 0.51 })).toBeNull();
    // Signed toward the first player: the sum flatters Wilt here, and Shaq when it's positive.
    expect(overlapLine(names, why)).toMatch(/7 points more for Wilt/);
    expect(overlapLine(names, { ...why, leftover: 0.07 })).toMatch(/7 points more for Shaq/);
  });

  it("box score adds up to the final score", () => {
    const log = playGame(J, S, 3);
    const box = boxScore(log);
    expect([box.a.pts, box.b.pts]).toEqual(log.final.score);
    expect(box.shots.length).toBe(box.a.tried + box.b.tried);
  });
});

describe("names and kits", () => {
  it("short names drop suffixes; mirrors and same surnames stay apart", () => {
    expect(shortName("Larry Nance Jr.")).toBe("Nance");
    expect(
      matchupNames(
        { slug: "x", name: "Ann Lee" },
        "peak",
        { slug: "x", name: "Ann Lee" },
        "career",
      ),
    ).toEqual({ a: "Lee (peak)", b: "Lee (career)" });
    expect(
      matchupNames({ slug: "x", name: "Ann Lee" }, "peak", { slug: "y", name: "Bo Lee" }, "peak"),
    ).toEqual({ a: "Ann Lee", b: "Bo Lee" });
  });
  it("the tale of the tape uses full names, except for one-name legends", () => {
    expect(fullName({ slug: "paul-pierce", name: "Paul Pierce" })).toBe("Paul Pierce");
    expect(fullName({ slug: "jordan", name: "Michael Jordan" })).toBe("Jordan");
    expect(fullName({ slug: "lebron", name: "LeBron James" })).toBe("LeBron");
    expect(fullName({ slug: "kobe", name: "Kobe Bryant" })).toBe("Kobe");
    expect(fullName({ slug: "wilt", name: "Wilt Chamberlain" })).toBe("Wilt");
    expect(
      matchupNames(
        { slug: "joe-johnson", name: "Joe Johnson" },
        "peak",
        { slug: "paul-pierce", name: "Paul Pierce" },
        "peak",
        "full",
      ),
    ).toEqual({ a: "Joe Johnson", b: "Paul Pierce" });
    // The scoreboard keeps short names.
    expect(
      matchupNames(
        { slug: "joe-johnson", name: "Joe Johnson" },
        "peak",
        { slug: "paul-pierce", name: "Paul Pierce" },
        "peak",
      ),
    ).toEqual({ a: "Johnson", b: "Pierce" });
  });
  it("same colors: the second player switches; numbers stay readable", () => {
    const [a, b] = matchupKits(["#552583", "#FDB927"], ["#552583", "#FDB927"]);
    expect(b.jersey).toBe("#FDB927");
    expect(a.numberInk).toBe("white");
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 0);
  });
});
