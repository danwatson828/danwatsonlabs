import { rng } from "@dwl/player-model/sim";
import { describe, expect, it } from "vitest";
import { EXAMPLE_BIG, EXAMPLE_SHOOTER, EXAMPLE_WING, makeProfile } from "./fixtures";
import { playGame, simulateGame } from "./game";
import { RULES } from "./params";
import type { GameEvent, GameLog, Profile, Side } from "./types";

const other = (s: Side): Side => (s === "a" ? "b" : "a");

function randomPair(seed: number): [Profile, Profile] {
  const r = rng(seed);
  const p = (slug: string) =>
    makeProfile({
      slug,
      body: { heightIn: 68 + r() * 20, firstStep: r() * 100, lateralQuickness: r() * 100 },
      ratings: {
        finishing: (r() - 0.5) * 6,
        midrange: (r() - 0.5) * 6,
        three: (r() - 0.5) * 6,
        ballSecurity: (r() - 0.5) * 6,
        offReb: (r() - 0.5) * 6,
        defReb: (r() - 0.5) * 6,
      },
    });
  return [p("x"), p("y")];
}

/** The rules every game must follow (ADR-010). */
function checkRules(log: GameLog) {
  const ev = log.events;
  expect(ev[0]).toMatchObject({ type: "check", off: "a", poss: 1 });
  const end = ev[ev.length - 1]!;
  expect(end.type).toBe("end");
  expect(ev.filter((e) => e.type === "end")).toHaveLength(1);

  const score: [number, number] = [0, 0];
  let lastShot: Extract<GameEvent, { type: "shot" }> | null = null;
  let mustClear: Side | null = null;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i]!;
    expect(e.i).toBe(i);
    if (e.type === "shot") {
      expect(mustClear).toBeNull(); // no shot before the clear
      expect(e.pts).toBe(e.made ? (e.move === "three" ? 2 : 1) : 0);
      if (e.blocked) expect(e.made).toBe(false);
      if (e.made) score[e.off === "a" ? 0 : 1] += e.pts;
      lastShot = e;
    }
    expect(e.score).toEqual(score);
    if (e.type === "clear") {
      expect(e.off).toBe(mustClear);
      mustClear = null;
    }
    if (e.type === "turnover") mustClear = other(e.off);
    if (e.type === "rebound" && !e.offensive) mustClear = other(e.off);
    if (e.type === "check" && lastShot && i > 0) {
      // Make-it-take-it, and fouls give the ball back: a check follows a make or a foul by the same player.
      const prev = ev[i - 1]!;
      expect(prev.type).toBe("shot");
      expect(e.off).toBe(prev.off);
      expect(prev.type === "shot" && (prev.made || prev.foul)).toBe(true);
    }
  }

  const [sa, sb] = log.final.score;
  expect([sa, sb]).toEqual(score);
  const hi = Math.max(sa, sb);
  const lo = Math.min(sa, sb);
  if (!log.final.safetyStop) {
    expect(hi >= RULES.cap || (hi >= RULES.to && hi - lo >= RULES.winBy)).toBe(true);
    expect(log.final.winner).toBe(sa > sb ? "a" : "b");
    // The game ended on the first score that met the rule: before the last make, it wasn't over.
    const before = lastShot!.score.map(
      (s, k) => s - (k === (lastShot!.off === "a" ? 0 : 1) ? lastShot!.pts : 0),
    );
    const bh = Math.max(...before);
    const bl = Math.min(...before);
    expect(bh >= RULES.cap || (bh >= RULES.to && bh - bl >= RULES.winBy)).toBe(false);
  }
}

describe("rules (ADR-010)", () => {
  it("hold in every game across many random matchups and seeds", () => {
    for (let i = 0; i < 300; i++) {
      const [a, b] = randomPair(i);
      checkRules(playGame(a, b, i * 7919));
    }
  });

  it("hold for the fictional examples", () => {
    for (const [a, b] of [
      [EXAMPLE_WING, EXAMPLE_BIG],
      [EXAMPLE_SHOOTER, EXAMPLE_BIG],
      [EXAMPLE_BIG, EXAMPLE_SHOOTER],
    ] as const)
      for (let s = 0; s < 50; s++) checkRules(playGame(a, b, s));
  });

  it("the safety stop is never reached", () => {
    let stops = 0;
    let longest = 0;
    for (let i = 0; i < 100_000; i++) {
      const [a, b] = randomPair(i % 500);
      const g = simulateGame(a, b, i, i % 2 === 0 ? "a" : "b");
      if (g.safetyStop) stops++;
      longest = Math.max(longest, g.possessions);
    }
    expect(stops).toBe(0);
    expect(longest).toBeLessThan(RULES.safetyStop / 2);
  });

  it("no free throws: fouls only give the ball back", () => {
    let fouls = 0;
    for (let s = 0; s < 200; s++)
      for (const e of playGame(EXAMPLE_WING, EXAMPLE_BIG, s).events)
        if (e.type === "shot" && e.foul) {
          fouls++;
          expect(e.pts).toBe(e.made ? (e.move === "three" ? 2 : 1) : 0);
        }
    expect(fouls).toBeGreaterThan(0);
  });
});

describe("determinism (ADR-012)", () => {
  it("the same players and seed give the same log", () => {
    expect(JSON.stringify(playGame(EXAMPLE_WING, EXAMPLE_BIG, 42))).toBe(
      JSON.stringify(playGame(EXAMPLE_WING, EXAMPLE_BIG, 42)),
    );
  });

  it("different seeds give different games", () => {
    const logs = new Set(
      Array.from({ length: 20 }, (_, s) =>
        JSON.stringify(playGame(EXAMPLE_WING, EXAMPLE_BIG, s).events),
      ),
    );
    expect(logs.size).toBe(20);
  });

  it("the presentation stream never changes an outcome", () => {
    const strip = (log: GameLog) =>
      log.events.map((e) => {
        const { x, y, ...rest } = e as GameEvent & { x?: number; y?: number };
        void x;
        void y;
        return rest;
      });
    for (let s = 0; s < 20; s++) {
      const one = playGame(EXAMPLE_WING, EXAMPLE_BIG, s);
      const two = playGame(EXAMPLE_WING, EXAMPLE_BIG, s, { presentationSalt: 12345 });
      expect(strip(two)).toEqual(strip(one));
      expect(JSON.stringify(two)).not.toBe(JSON.stringify(one));
    }
  });

  it("the fast simulation and the logged game agree", () => {
    for (let s = 0; s < 50; s++) {
      const log = playGame(EXAMPLE_WING, EXAMPLE_SHOOTER, s);
      const fast = simulateGame(EXAMPLE_WING, EXAMPLE_SHOOTER, s, "a");
      expect(fast.score).toEqual(log.final.score);
      expect(fast.winner).toBe(log.final.winner);
      expect(fast.possessions).toBe(log.final.possessions);
    }
  });

  it("golden logs match byte for byte", async () => {
    for (const [a, b, seed] of [
      [EXAMPLE_WING, EXAMPLE_BIG, 42],
      [EXAMPLE_SHOOTER, EXAMPLE_BIG, 7],
    ] as const) {
      const log = playGame(a, b, seed, { dataVersion: "fixtures" });
      await expect(JSON.stringify(log, null, 2) + "\n").toMatchFileSnapshot(
        `./__golden__/${a.slug}-vs-${b.slug}-${seed}.json`,
      );
    }
  });
});

describe("tags", () => {
  it("are plain facts about the game", () => {
    for (let s = 0; s < 100; s++) {
      const log = playGame(EXAMPLE_WING, EXAMPLE_SHOOTER, s);
      const shots = log.events.filter((e) => e.type === "shot" && e.made);
      expect(shots[0]!.tags).toContain("firstScore");
      for (const e of log.events) {
        if (e.tags?.includes("longShot"))
          expect(e.type === "shot" && e.made && e.pMake < 0.3).toBe(true);
        if (e.tags?.includes("scalabrineFactor")) throw new Error("no factor in this matchup");
      }
    }
  });

  it("mark the rolls the Scalabrine factor decided, and no others", () => {
    const scal = makeProfile({ slug: "s", scalabrineFactor: 2 });
    const plain = makeProfile({ slug: "p" });
    let tagged = 0;
    for (let s = 0; s < 50; s++) {
      const log = playGame(scal, plain, s);
      for (const e of log.events) if (e.tags?.includes("scalabrineFactor")) tagged++;
    }
    expect(tagged).toBeGreaterThan(0);
    // Same factor on both sides cancels: nothing is decided by it.
    const both = makeProfile({ slug: "t", scalabrineFactor: 2 });
    for (let s = 0; s < 50; s++)
      for (const e of playGame(both, scal, s).events)
        expect(e.tags ?? []).not.toContain("scalabrineFactor");
  });
});

describe("C1: two average players (model spec, section 6)", () => {
  it("score on 42-48% of possessions", () => {
    const avg = makeProfile();
    let scores = 0;
    let possessions = 0;
    for (let g = 0; g < 20_000; g++) {
      const r = simulateGame(avg, makeProfile({ slug: "avg2" }), g, g % 2 ? "a" : "b");
      scores += r.scoringPossessions[0] + r.scoringPossessions[1];
      possessions += r.possessions;
    }
    const rate = scores / possessions;
    expect(rate).toBeGreaterThan(0.42);
    expect(rate).toBeLessThan(0.48);
  });

  it("a strong scorer against a weak defender scores far more often", () => {
    const weak = makeProfile({
      slug: "weak",
      body: { lateralQuickness: 20, heightIn: 74, standingReachIn: 96 },
      ratings: { onBallDefense: -2, hands: -1.5, rimProtection: -1.5, defReb: -1.5 },
    });
    let scores = 0;
    let possessions = 0;
    for (let g = 0; g < 5_000; g++) {
      const r = simulateGame(EXAMPLE_WING, weak, g, "a");
      scores += r.scoringPossessions[0];
      possessions += r.possessionsBySide[0];
    }
    expect(scores / possessions).toBeGreaterThan(0.6);
  });
});
