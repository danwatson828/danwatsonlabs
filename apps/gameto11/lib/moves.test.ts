import { describe, expect, it } from "vitest";
import type { Beat } from "./beats";
import { choreograph, styleOf } from "./moves";

const beat = (over: Partial<Beat>): Beat =>
  ({
    off: "a",
    kind: "make",
    move: "drive",
    tags: [],
    score: [1, 0],
    next: "a",
    ...over,
  }) as Beat;
const at = { o: { x: 200, y: 12 }, d: { x: 240, y: 12 }, rimX: 360, dunkJump: -50 };

describe("how each move looks", () => {
  it("a big man's drive is a dunk, a guard's is a layup, and a missed dunk is a layup", () => {
    expect(styleOf(beat({}), 85)).toBe("dunk");
    expect(styleOf(beat({}), 74)).toBe("layup");
    expect(styleOf(beat({ kind: "miss" }), 85)).toBe("layup");
    expect(styleOf(beat({ move: "fadeaway" }), 78)).toBe("fadeaway");
    expect(styleOf(beat({ kind: "turnover" }), 85)).toBe("none");
  });

  it("a dunk flies to the rim, hangs on it, and rattles it", () => {
    const up = choreograph(beat({}), 1, 85, at);
    expect(at.o.x + up.o.dx).toBe(at.rimX);
    expect(up.o.jump).toBe(at.dunkJump);
    expect(up.arc).toBe(0); // the ball goes with his hand
    const hang = choreograph(beat({}), 2, 85, at);
    expect(hang.o.jump).toBeLessThan(0);
    expect(hang.rimShake && hang.netSnap && hang.shake).toBe(true);
  });

  it("a fadeaway leans back and hangs higher than a pull-up; a three hangs highest", () => {
    const fade = choreograph(beat({ move: "fadeaway" }), 1, 78, at);
    const pull = choreograph(beat({ move: "pullup" }), 1, 78, at);
    const three = choreograph(beat({ move: "three" }), 1, 78, at);
    expect(fade.o.tilt).toBeLessThan(0);
    expect(fade.o.dx).toBeLessThan(0);
    expect(fade.arc).toBeLessThan(pull.arc);
    expect(three.arc).toBeLessThan(fade.arc);
  });

  it("a signature move gets the ring", () => {
    expect(choreograph(beat({ move: "post", tags: ["signature"] }), 1, 85, at).aura).toBe(true);
    expect(choreograph(beat({ move: "post" }), 1, 85, at).aura).toBe(false);
  });
});
