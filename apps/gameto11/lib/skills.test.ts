import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ExportedProfile } from "@dwl/gameto11-engine";
import type { Pick } from "./pick";
import { percentile, skill, SKILLS } from "./skills";

const load = (slug: string): Pick => {
  const profile = JSON.parse(
    readFileSync(new URL(`../../../data/gameto11/players/${slug}.json`, import.meta.url), "utf8"),
  ) as ExportedProfile;
  return { entry: {} as Pick["entry"], profile, window: "peak" };
};
const get = (slug: string, label: string) =>
  skill(
    load(slug),
    SKILLS.find((s) => s.label === label)!,
  );

describe("skills on the tale of the tape", () => {
  it("turns an era z-score into a percentile, 50 for average", () => {
    expect([-1, 0, 1].map(percentile)).toEqual([16, 50, 84]);
    expect([percentile(-9), percentile(9)]).toEqual([1, 99]);
  });

  it("reads real box-score skills", () => {
    // Kobe's peak 1-on-1 is the best of his time; Curry's three is too.
    expect(get("kobe", "1-on-1").v).toBeGreaterThanOrEqual(95);
    expect(get("curry", "Three").v).toBeGreaterThanOrEqual(95);
    // Shaq protected the rim and couldn't shoot threes.
    expect(get("shaq", "Rim protection").v).toBeGreaterThan(get("shaq", "Three").v);
  });

  it("shows every player's own numbers, with nothing added", () => {
    // A role player's card reads like a role player's: average or below at most things.
    const card = SKILLS.map((s) => get("scalabrine", s.label).v);
    expect(Math.max(...card)).toBeLessThan(75);
    expect(card.filter((v) => v <= 50).length).toBeGreaterThanOrEqual(5);
  });
});
