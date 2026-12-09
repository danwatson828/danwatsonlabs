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

  it("anyone else gets the neutral tone and a steady hairstyle", () => {
    const l = lookFor("someone-fictional", {});
    expect(l.skin).toBe(0);
    expect(lookFor("someone-fictional", {})).toEqual(l);
  });
});
