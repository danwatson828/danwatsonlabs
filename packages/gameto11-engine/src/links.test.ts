import { describe, expect, it } from "vitest";
import { formatLink, linkVersion, parseLink, versionStatus } from "./links";

const SLUGS = new Set(["jordan", "lebron", "bobby-jones-1974"]);
const ALIASES: Record<string, string> = {
  mj: "jordan",
  "michael-jordan": "jordan",
  "king-james": "lebron",
};
const resolve = (s: string) => (SLUGS.has(s) ? s : (ALIASES[s] ?? null));
const fixedSeed = () => 1234;

describe("parseLink (model spec, section 10)", () => {
  const cases: [string, string, Partial<ReturnType<typeof parseLink>>][] = [
    [
      "valid",
      "a=jordan&b=lebron&seed=42",
      { a: "jordan", b: "lebron", seed: 42, seedGenerated: false, aw: "peak", bw: "peak" },
    ],
    ["alias", "a=MJ&b=lebron&seed=1", { a: "jordan" }],
    ["unknown slug", "a=jordan&b=xyz&seed=1", { a: "jordan", b: null, unknown: ["xyz"] }],
    ["mirror", "a=jordan&b=jordan&seed=1", { a: "jordan", b: "jordan" }],
    [
      "peak against career",
      "a=jordan&b=jordan&aw=peak&bw=career&seed=1",
      { aw: "peak", bw: "career" },
    ],
    ["bad window", "a=jordan&b=lebron&aw=prime&seed=1", { aw: "peak" }],
    ["missing seed", "a=jordan&b=lebron", { seed: 1234, seedGenerated: true }],
    ["text seed", "a=jordan&b=lebron&seed=abc", { seed: 1234, seedGenerated: true }],
    ["negative seed", "a=jordan&b=lebron&seed=-1", { seed: 1234, seedGenerated: true }],
    ["too big", "a=jordan&b=lebron&seed=4294967296", { seed: 1234, seedGenerated: true }],
    ["largest", "a=jordan&b=lebron&seed=4294967295", { seed: 4294967295, seedGenerated: false }],
    ["leading zeros", "a=jordan&b=lebron&seed=042", { seed: 42, seedGenerated: false }],
    ["decimal", "a=jordan&b=lebron&seed=4.2", { seed: 1234, seedGenerated: true }],
    ["version", "a=jordan&b=lebron&seed=1&v=0.1-3f9a1c", { v: "0.1-3f9a1c" }],
    ["extra parameters", "a=jordan&b=lebron&seed=1&utm_source=x", { a: "jordan", seed: 1 }],
    ["clash slug", "a=bobby-jones-1974&b=lebron&seed=1", { a: "bobby-jones-1974" }],
    ["empty", "", { a: null, b: null, seedGenerated: true }],
  ];

  for (const [name, query, want] of cases)
    it(name, () => {
      expect(parseLink(query, resolve, fixedSeed)).toMatchObject(want);
    });
});

describe("formatLink", () => {
  it("round-trips and leaves out the defaults", () => {
    const q = formatLink({
      a: "jordan",
      b: "lebron",
      aw: "peak",
      bw: "career",
      seed: 42,
      v: "0.1-3f9a1c",
    });
    expect(q).toBe("a=jordan&b=lebron&seed=42&bw=career&v=0.1-3f9a1c");
    expect(parseLink(q, resolve, fixedSeed)).toMatchObject({
      a: "jordan",
      b: "lebron",
      bw: "career",
      seed: 42,
    });
  });
});

describe("versions (ADR-012)", () => {
  it("uses major.minor and six characters of the data hash", () => {
    expect(linkVersion("0.1.7", "3f9a1c0d22")).toBe("0.1-3f9a1c");
  });

  it("says whether a link's game replays exactly", () => {
    expect(versionStatus(undefined, "0.1-3f9a1c")).toBe("current");
    expect(versionStatus("0.1-3f9a1c", "0.1-3f9a1c")).toBe("current");
    expect(versionStatus("0.1-000000", "0.1-3f9a1c")).toBe("older");
    expect(versionStatus("0.0-3f9a1c", "0.1-3f9a1c")).toBe("older");
  });
});
