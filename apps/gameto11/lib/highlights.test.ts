import { describe, expect, it } from "vitest";
import { fromExport, narrate, playGame, type ExportedProfile } from "@dwl/gameto11-engine";
import shaq from "../../../data/gameto11/players/shaq.json";
import curry from "../../../data/gameto11/players/curry.json";
import { buildBeats, type Beat } from "./beats";
import { callout } from "./callouts";
import { pickHighlights, REEL_LENGTH } from "./highlights";

const a = fromExport(shaq as unknown as ExportedProfile, "peak");
const b = fromExport(curry as unknown as ExportedProfile, "peak");
const names = { a: "Shaq", b: "Curry" };
const heights = { a: 85, b: 74 };

describe("the highlight reel", () => {
  it("shows a few plays in order, ending on the winner and the final whistle", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const log = playGame(a, b, seed);
      const beats = buildBeats(log, narrate(log, names));
      const reel = pickHighlights(beats);
      expect(reel.length).toBeLessThanOrEqual(REEL_LENGTH + 1);
      expect(reel.length).toBeLessThan(beats.length);
      expect(reel.at(-1)!.kind).toBe("end");
      expect(reel.at(-2)!.line.i).toBe(beats.at(-2)!.line.i);
      const order = reel.map((h) => h.line.i);
      expect(order).toEqual([...order].sort((x, y) => x - y));
      // The scoreboard jumps to the score just before each play.
      for (const h of reel) {
        const k = beats.findIndex((x) => x.line.i === h.line.i);
        expect(h.before).toEqual(k ? beats[k - 1]!.score : [0, 0]);
      }
    }
  });

  it("is the same reel every time for the same game", () => {
    const log = playGame(a, b, 9);
    const beats = buildBeats(log, narrate(log, names));
    expect(pickHighlights(beats)).toEqual(pickHighlights(beats));
  });
});

describe("Gus's calls", () => {
  const make = (move: Beat["move"], tags: Beat["tags"] = [], off: "a" | "b" = "a") =>
    ({ kind: "make", move, tags, off, next: off, line: { i: 0 }, pop: { main: "+1" } }) as Beat;

  it("big men slam, guards lay it up, and a big dunk gets the big call", () => {
    expect(callout(make("drive"), names, heights)).toBe("Shaq with the slam!");
    expect(callout(make("drive", [], "b"), names, heights)).toBe("Curry to the hole!");
    expect(callout(make("drive", ["leadChange"]), names, heights)).toMatch(/^Boomshakalaka!/);
  });

  it("names the shot and the streak", () => {
    expect(callout(make("fadeaway"), names, heights)).toBe("Fadeaway is good by Shaq!");
    expect(callout(make("three", ["run:3"], "b"), names, heights)).toMatch(/Curry is heating up!$/);
    expect(callout(make("three", ["run:4"], "b"), names, heights)).toMatch(/Curry is on fire!$/);
    // Said once, not on every bucket of a long run.
    expect(callout(make("three", ["run:5"], "b"), names, heights)).not.toMatch(/fire|heating/);
    expect(callout(make("drive", ["run:5"]), names, heights)).toBe("Shaq with the slam!");
  });

  it("calls every play in a real game in a few words", () => {
    const log = playGame(a, b, 3);
    for (const h of pickHighlights(buildBeats(log, narrate(log, names)))) {
      const c = callout(h, names, heights);
      expect(c).toBeTruthy();
      expect(c!.split(" ").length).toBeLessThanOrEqual(10);
    }
  });
});
