import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../scripts/csv.mjs";
import { lookFor, toLook } from "./looks";

const read = (f: string) =>
  readFileSync(new URL(`../../../data/gameto11/${f}`, import.meta.url), "utf8");

describe("looks.csv", () => {
  const rows = parseCsv(read("looks.csv"));
  const index = JSON.parse(read("index.json")) as { index: { slug: string; featured: boolean }[] };
  const slugs = new Set(index.index.map((p) => p.slug));

  it("every row is valid, has a source and names a real player", () => {
    for (const r of rows) {
      expect(() => toLook(r)).not.toThrow();
      expect(r.source).not.toBe("");
      expect(slugs.has(r.slug!)).toBe(true);
    }
  });

  it("every featured player has a curated look", () => {
    const curated = new Set(rows.map((r) => r.slug));
    for (const p of index.index.filter((x) => x.featured)) expect(curated.has(p.slug)).toBe(true);
  });

  // Review: "Kevin Garnett was bald his whole career. Jason Kidd is black in the game but is
  // white. These are legends." The looks were then checked against each player's photo; these
  // are the basics a fan would spot first, pinned so they can't slip again.
  it("legends look like themselves: the basics fans know", () => {
    const look = (slug: string) => toLook(rows.find((r) => r.slug === slug)!);
    for (const s of ["kevin-garnett", "jordan", "shaq", "charles-barkley", "kobe", "bruce-bowen"])
      expect(look(s).hair, s).toBe("bald");
    // Light skin (1-3 on the six-tone scale).
    for (const s of ["jason-kidd", "bird", "jerry-west", "dirk-nowitzki", "curry", "jokic"])
      expect(look(s).skin, s).toBeLessThanOrEqual(3);
    // Deep skin (5-6).
    for (const s of ["kevin-garnett", "bill-russell", "wilt", "hakeem", "moses-malone"])
      expect(look(s).skin, s).toBeGreaterThanOrEqual(5);
    expect(look("bird").hairColor).toBe("blond");
    expect(look("dave-cowens").hairColor).toBe("red");
    expect(look("bill-walton").hairColor).toBe("red");
    expect(look("julius-erving").hair).toBe("afro");
    expect(look("allen-iverson").hair).toBe("braids");
    expect(look("chris-mullin").hair).toBe("flat-top");
    for (const s of ["george-mikan", "kareem", "james-worthy", "horace-grant"])
      expect(look(s).extras, s).toContain("goggles");
    expect(look("wilt").extras).toContain("headband");
    expect(look("bird").extras).toContain("mustache");
  });

  it("anyone else gets the neutral tone and a steady hairstyle", () => {
    const l = lookFor("someone-fictional", {});
    expect(l.skin).toBe(0);
    expect(lookFor("someone-fictional", {})).toEqual(l);
  });
});
