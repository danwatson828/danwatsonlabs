import { describe, expect, it } from "vitest";
import type { IndexEntry } from "@dwl/gameto11-engine";
import { normalize, resolver, searchPlayers, surprise, type TeamRow } from "./search";

// Fictional players (data honesty: tests don't need real ones).
const P = (
  slug: string,
  name: string,
  years: [number, number],
  teams: string[],
  o: Partial<IndexEntry> = {},
): IndexEntry => ({
  slug,
  aliases: [],
  name,
  years,
  position: "G",
  teams,
  featured: false,
  legend: false,
  confidence: "solid",
  ...o,
});
const INDEX = [
  P("ace-hart", "Ace Hart", [1960, 1972], ["BOS"], {
    featured: true,
    legend: true,
    aliases: ["ah"],
  }),
  P("bo-hart", "Bo Hart Jr.", [2005, 2015], ["LAL"], { position: "F-C" }),
  P("cy-zoltan", "Cy Zoltán", [1990, 2001], ["LAL", "BOS"]),
  // Featured for fun, not greatness: listed like anyone else.
  P("di-quill", "Di Quill", [2001, 2011], ["MIA"], { featured: true }),
];
const TEAMS: TeamRow[] = [
  { franchise: "LAL", from: 1948, to: 1959, city: "Minneapolis", name: "Lakers" },
  { franchise: "LAL", from: 1960, to: null, city: "Los Angeles", name: "Lakers" },
  { franchise: "BOS", from: 1946, to: null, city: "Boston", name: "Celtics" },
];

describe("searchPlayers", () => {
  it("finds by slug, alias, name start, any word and accents", () => {
    expect(searchPlayers(INDEX, TEAMS, "ah")[0]!.slug).toBe("ace-hart");
    expect(searchPlayers(INDEX, TEAMS, "hart").map((p) => p.slug)).toEqual(["ace-hart", "bo-hart"]);
    expect(searchPlayers(INDEX, TEAMS, "zoltan")[0]!.slug).toBe("cy-zoltan");
    expect(normalize("Zoltán!")).toBe("zoltan");
  });
  it("finds a team's players, under old names too", () => {
    expect(
      searchPlayers(INDEX, TEAMS, "lakers")
        .map((p) => p.slug)
        .sort(),
    ).toEqual(["bo-hart", "cy-zoltan"]);
    expect(searchPlayers(INDEX, TEAMS, "minneapolis")).toEqual([]);
  });
  it("filters by era, position, legends and team", () => {
    expect(searchPlayers(INDEX, TEAMS, "", { era: "shot-clock" }).map((p) => p.slug)).toEqual([
      "ace-hart",
    ]);
    expect(searchPlayers(INDEX, TEAMS, "", { position: "C" }).map((p) => p.slug)).toEqual([
      "bo-hart",
    ]);
    expect(searchPlayers(INDEX, TEAMS, "", { legends: true })).toHaveLength(1);
    expect(searchPlayers(INDEX, TEAMS, "", { team: "BOS" })).toHaveLength(2);
  });
  it("lists legends first when the box is empty, and everyone else by career", () => {
    expect(searchPlayers(INDEX, TEAMS, "").map((p) => p.slug)).toEqual([
      "ace-hart",
      "cy-zoltan",
      "bo-hart",
      "di-quill",
    ]);
  });
});

describe("surprise and links", () => {
  it("picks someone other than the first pick", () => {
    expect(surprise(INDEX, {}, () => 0.99, "cy-zoltan")!.slug).not.toBe("cy-zoltan");
  });
  it("resolves slugs and aliases in any case", () => {
    const r = resolver(INDEX);
    expect(r("AH")).toBe("ace-hart");
    expect(r("nobody")).toBeNull();
  });
});
