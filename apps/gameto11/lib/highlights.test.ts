import { describe, expect, it } from "vitest";
import { fromExport, narrate, playGame, type ExportedProfile } from "@dwl/gameto11-engine";
import shaq from "../../../data/gameto11/players/shaq.json";
import curry from "../../../data/gameto11/players/curry.json";
import { buildBeats, type Beat } from "./beats";
import { callout } from "./callouts";
import { boxScore } from "./box";
import { lineSoFar, pickHighlights, REEL_LENGTH, timeline } from "./highlights";

const a = fromExport(shaq as unknown as ExportedProfile, "peak");
const b = fromExport(curry as unknown as ExportedProfile, "peak");
const names = { a: "Shaq", b: "Curry" };
const heights = { a: { heightIn: 85, vertical: 80 }, b: { heightIn: 74, vertical: 60 } };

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
    ({
      kind: "make",
      move,
      tags,
      off,
      next: off,
      line: { i: 0 },
      pop: { main: "+1" },
      score: off === "a" ? [6, 5] : [5, 6],
    }) as Beat;

  it("big men slam, guards lay it up, and a big dunk gets the big call", () => {
    expect(callout(make("drive"), names, heights)).toBe("Shaq with the slam!");
    expect(callout(make("drive", [], "b"), names, heights)).toBe("Curry to the hole!");
    expect(callout(make("drive", ["leadChange"]), names, heights)).toMatch(/^Boomshakalaka!/);
  });

  it("says the score when it's the story", () => {
    expect(callout(make("three", ["leadChange"], "b"), names, heights)).toMatch(
      /Curry takes the lead, 6–5!$/,
    );
    expect(callout(make("pullup", ["gamePoint"]), names, heights)).toMatch(/Game point, 6–5!$/);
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

describe("the broadcast timeline", () => {
  it("ticks through every play once, in order, and plays out each highlight", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const log = playGame(a, b, seed);
      const all = buildBeats(log, narrate(log, names));
      const reel = pickHighlights(all);
      const steps = timeline(all, reel);
      // The scoreboard and the list reach every play, never going back.
      const shown = steps.map((s) => s.shown);
      expect(shown).toEqual([...shown].sort((x, y) => x - y));
      expect(new Set(shown.filter((k) => k >= 0))).toEqual(new Set(all.map((_, k) => k)));
      expect(steps.filter((s) => s.kind === "play")).toHaveLength(reel.length * 3);
      const last = steps.at(-1)!;
      expect([last.kind, last.phase, last.shown]).toEqual(["play", 2, all.length - 1]);
    }
  });

  it("keeps a running line that ends on the box score", () => {
    const log = playGame(a, b, 6);
    const all = buildBeats(log, narrate(log, names));
    const box = boxScore(log);
    for (const side of ["a", "b"] as const) {
      const l = lineSoFar(all, all.length - 1, side);
      expect(l.pts).toBe(box[side].pts);
      expect(l.made).toBe(box[side].made);
    }
  });
});
