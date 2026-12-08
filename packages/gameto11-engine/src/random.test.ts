import { describe, expect, it } from "vitest";
import { gameSeed, hashString, matchupSeed, roll } from "./random";

describe("roll: keyed game stream (model spec, section 8)", () => {
  it("is a pure function of its key", () => {
    expect(roll(42, 3, 0, 6)).toBe(roll(42, 3, 0, 6));
    expect(roll(42, 3, 0, 6)).not.toBe(roll(42, 3, 1, 6));
    expect(roll(42, 3, 0, 6)).not.toBe(roll(42, 4, 0, 6));
    expect(roll(42, 3, 0, 6)).not.toBe(roll(43, 3, 0, 6));
    expect(roll(42, 3, 0, 6)).not.toBe(roll(42, 3, 0, 7));
  });

  it("is uniform enough on [0, 1)", () => {
    const n = 100_000;
    const buckets = new Array(10).fill(0);
    let sum = 0;
    let lo = 1;
    let hi = 0;
    for (let i = 0; i < n; i++) {
      const u = roll(7, i, i % 3, (i % 9) + 1);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
      sum += u;
      buckets[Math.floor(u * 10)]++;
    }
    expect(lo).toBeGreaterThanOrEqual(0);
    expect(hi).toBeLessThan(1);
    expect(sum / n).toBeCloseTo(0.5, 2);
    for (const b of buckets) expect(Math.abs(b - n / 10)).toBeLessThan(n / 100);
  });
});

describe("seeds", () => {
  it("game seeds differ by game", () => {
    const seen = new Set(Array.from({ length: 1000 }, (_, g) => gameSeed(99, g)));
    expect(seen.size).toBe(1000);
  });

  it("hashString is stable and spreads", () => {
    expect(hashString("jordan")).toBe(hashString("jordan"));
    expect(hashString("jordan")).not.toBe(hashString("jordam"));
  });

  it("matchup seed ignores order but not windows or versions", () => {
    const base = {
      modelVersion: "0.1.0",
      dataVersion: "d1",
      a: { slug: "jordan", window: "peak" as const },
      b: { slug: "lebron", window: "peak" as const },
    };
    const s = matchupSeed(base);
    expect(matchupSeed({ ...base, a: base.b, b: base.a })).toBe(s);
    expect(matchupSeed({ ...base, b: { slug: "lebron", window: "career" } })).not.toBe(s);
    expect(matchupSeed({ ...base, dataVersion: "d2" })).not.toBe(s);
    expect(matchupSeed({ ...base, modelVersion: "0.2.0" })).not.toBe(s);
  });
});
