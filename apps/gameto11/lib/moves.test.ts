import { describe, expect, it } from "vitest";
import type { Beat } from "./beats";
import { isDunk } from "./dunks";
import { excitement } from "./highlights";
import { choreograph, styleOf } from "./moves";

const beat = (over: Partial<Beat>): Beat =>
  ({
    off: "a",
    line: { i: 1 },
    kind: "make",
    move: "drive",
    tags: [],
    score: [1, 0],
    next: "a",
    ...over,
  }) as Beat;
const BIG = { heightIn: 85, vertical: 80 };
const GUARD = { heightIn: 74, vertical: 60 };
const LEAPER = { heightIn: 75, vertical: 90 };
const at = { o: { x: 200, y: 12 }, d: { x: 240, y: 12 }, rimX: 360, dunkJump: -50 };

describe("how each move looks", () => {
  it("a big man's drive is a dunk, a guard's is a layup, and a missed dunk is a layup", () => {
    expect(styleOf(beat({}), BIG)).toBe("dunk");
    expect(styleOf(beat({}), GUARD)).toBe("layup");
    expect(styleOf(beat({ kind: "miss" }), BIG)).toBe("layup");
    expect(styleOf(beat({ move: "fadeaway" }), BIG)).toBe("fadeaway");
    expect(styleOf(beat({ kind: "turnover" }), BIG)).toBe("none");
    // A leaper dunks too, and a dunker's putback is a slam.
    expect(styleOf(beat({}), LEAPER)).toBe("dunk");
    expect(styleOf(beat({ move: "putback" }), BIG)).toBe("dunk");
  });

  it("a dunk flies to the rim, hangs on it, and rattles it", () => {
    const up = choreograph(beat({}), 1, BIG, at);
    expect(at.o.x + up.o.dx).toBe(at.rimX);
    expect(up.o.jump).toBe(at.dunkJump);
    expect(up.arc).toBe(0); // the ball goes with his hand
    const hang = choreograph(beat({}), 2, BIG, at);
    expect(hang.o.jump).toBeLessThan(0);
    expect(hang.rimShake && hang.netSnap && hang.shake).toBe(true);
  });

  it("a fadeaway leans back and hangs higher than a pull-up; a three hangs highest", () => {
    const fade = choreograph(beat({ move: "fadeaway" }), 1, BIG, at);
    const pull = choreograph(beat({ move: "pullup" }), 1, BIG, at);
    const three = choreograph(beat({ move: "three" }), 1, BIG, at);
    expect(fade.o.tilt).toBeLessThan(0);
    expect(fade.o.dx).toBeLessThan(0);
    expect(fade.arc).toBeLessThan(pull.arc);
    expect(three.arc).toBeLessThan(fade.arc);
  });

  it("a signature move gets the ring", () => {
    expect(choreograph(beat({ move: "post", tags: ["signature"] }), 1, BIG, at).aura).toBe(true);
    expect(choreograph(beat({ move: "post" }), 1, BIG, at).aura).toBe(false);
  });
});

describe("who dunks", () => {
  it("dunkers dunk some of their finishes, not all, and dunks lead the reel", () => {
    const drives = (h: { heightIn: number; vertical: number }) =>
      Array.from({ length: 200 }, (_, i) =>
        isDunk(beat({ line: { i } as Beat["line"] }), h),
      ).filter(Boolean).length / 200;
    // Shaq dunks most of his drives, Kobe about half, a 6'2" guard with average bounce none.
    expect(drives(BIG)).toBeCloseTo(0.6, 1);
    expect(drives({ heightIn: 78, vertical: 88 })).toBeCloseTo(0.38, 1);
    expect(drives(GUARD)).toBe(0);
    // Only a big man dunks a post-up (the drop step), and nobody dunks a miss.
    const post = (i: number) => beat({ move: "post", line: { i } as Beat["line"] });
    expect([0, 1].map((i) => isDunk(post(i), BIG))).toEqual([false, true]);
    expect(isDunk(post(1), { heightIn: 79, vertical: 88 })).toBe(false);
    expect(isDunk(beat({ kind: "miss" }), BIG)).toBe(false);
    const hops = { a: BIG, b: GUARD };
    expect(excitement(beat({}), hops)).toBeGreaterThan(
      excitement(beat({ move: "fadeaway" }), hops),
    );
  });
});
