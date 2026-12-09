import { describe, expect, it } from "vitest";
import type { Beat } from "./beats";
import { crowdLevel, cuesFor, spoken } from "./sound-cues";

const beat = (kind: Beat["kind"], main = "+1"): Beat =>
  ({ kind, pop: { main, at: { x: 0, y: 0 } } }) as Beat;

describe("the arena's sounds follow the play", () => {
  it("a make swishes and the crowd cheers, louder on a big moment", () => {
    expect(cuesFor(beat("make"), 2)).toEqual(["swish", "cheer"]);
    expect(cuesFor(beat("make"), 2, ["leadChange"])).toEqual(["swish", "roar"]);
    expect(cuesFor(beat("make"), 2, ["run:4"])).toEqual(["swish", "roar"]);
  });

  it("a miss hits iron, a block thuds, a travel gets a whistle and a strip doesn't", () => {
    expect(cuesFor(beat("miss"), 2)).toEqual(["rim", "groan"]);
    expect(cuesFor(beat("block"), 1)).toEqual(["block"]);
    expect(cuesFor(beat("turnover", "TRAVEL!"), 2)).toEqual(["whistle"]);
    expect(cuesFor(beat("turnover", "STRIPPED!"), 2)).toEqual(["ooh"]);
  });

  it("every move starts with a dribble except a putback; the buzzer ends the game", () => {
    expect(cuesFor(beat("make"), 0)).toEqual(["dribble", "dribble"]);
    expect(cuesFor(beat("offReb"), 0)).toEqual([]);
    expect(cuesFor(beat("end"), 0)).toEqual([]);
    expect(cuesFor(beat("end"), 2)).toEqual(["buzzer", "roar"]);
  });

  it("the crowd gets louder late and close, and never past full", () => {
    expect(crowdLevel([9, 9])).toBeGreaterThan(crowdLevel([9, 2]));
    expect(crowdLevel([8, 3])).toBeGreaterThan(crowdLevel([1, 0]));
    expect(crowdLevel([15, 14])).toBeLessThanOrEqual(1);
  });
});

describe("Gus's lines read aloud", () => {
  it("reads a score as 'to'", () => {
    expect(spoken("Tatum cuts it to 7–5.")).toBe("Tatum cuts it to 7 to 5.");
  });
});
