import { describe, expect, it } from "vitest";
import { LINES, narrate, type Cue } from "./commentary";
import { EXAMPLE_BIG, EXAMPLE_SHOOTER, EXAMPLE_WING, makeProfile } from "./fixtures";
import { playGame } from "./game";

const NAMES = { a: "Wing", b: "Big" };
const CUES: Cue[] = ["make", "miss", "block", "foul", "turnover", "offReb", "end"];

describe("the line bank (PRD: the commentator)", () => {
  it("has at least three lines for every cue and every specific moment", () => {
    const groups = new Map<string, number>();
    for (const l of LINES) {
      const k = `${l.cue}|${(l.needs ?? []).join(",")}`;
      groups.set(k, (groups.get(k) ?? 0) + 1);
    }
    for (const c of CUES) expect(groups.get(`${c}|`) ?? 0).toBeGreaterThanOrEqual(3);
    for (const [k, n] of groups) expect(n, k).toBeGreaterThanOrEqual(3);
  });

  it("never uses pronouns for players", () => {
    for (const l of LINES)
      expect(l.text, l.text).not.toMatch(
        /\b(he|she|him|her|his|hers|they|them|their|himself|herself)\b/i,
      );
  });

  it("never makes a player the speaker", () => {
    for (const l of LINES) {
      expect(l.text).not.toMatch(/["“”]/);
      expect(l.text).not.toMatch(/\{(off|def|winner|loser)\}\s+(says|said|yells|tells)\b/i);
    }
  });

  it("uses only known placeholders", () => {
    for (const l of LINES)
      for (const [, k] of l.text.matchAll(/\{(\w+)\}/g))
        expect(["off", "def", "winner", "loser", "move", "pct", "score", "run"]).toContain(k);
  });
});

describe("narrate", () => {
  it("fills every placeholder and ends with the result", () => {
    for (let s = 0; s < 100; s++) {
      const log = playGame(EXAMPLE_WING, EXAMPLE_BIG, s);
      const pbp = narrate(log, NAMES);
      for (const p of pbp) expect(p.text).not.toMatch(/\{\w+\}/);
      const last = pbp[pbp.length - 1]!;
      const [sa, sb] = log.final.score;
      expect(last.text).toContain(`${Math.max(sa, sb)}–${Math.min(sa, sb)}`);
      expect(last.text).toContain(log.final.winner === "a" ? "Wing" : "Big");
    }
  });

  it("is a pure function of the log and the salt", () => {
    const log = playGame(EXAMPLE_SHOOTER, EXAMPLE_BIG, 7);
    const before = JSON.stringify(log);
    expect(narrate(log, NAMES)).toEqual(narrate(log, NAMES));
    expect(JSON.stringify(log)).toBe(before);
    expect(narrate(log, NAMES, { salt: 9 })).not.toEqual(narrate(log, NAMES));
  });

  it("rewording the bank never changes the game", () => {
    const log = playGame(EXAMPLE_WING, EXAMPLE_BIG, 42);
    const plain = LINES.map((l) => ({ ...l, text: `${l.cue}.` }));
    expect(narrate(log, NAMES, { lines: plain }).map((p) => p.i)).toEqual(
      narrate(log, NAMES).map((p) => p.i),
    );
  });

  it("calls the moments the log tags", () => {
    let longShots = 0;
    for (let s = 0; s < 200; s++) {
      const log = playGame(EXAMPLE_WING, EXAMPLE_SHOOTER, s);
      const byI = new Map(narrate(log, NAMES).map((p) => [p.i, p.text]));
      const first = log.events.find((e) => e.type === "shot" && e.made)!;
      expect(LINES.filter((l) => l.needs?.includes("firstScore")).length).toBeGreaterThan(0);
      expect(byI.has(first.i)).toBe(true);
      for (const e of log.events)
        if (
          e.type === "shot" &&
          e.made &&
          e.tags?.includes("longShot") &&
          e.tags.length === 1 &&
          log.events[e.i + 1]?.type !== "end"
        ) {
          longShots++;
          expect(byI.get(e.i)).toContain(`${Math.round(e.pMake * 100)}%`);
        }
    }
    expect(longShots).toBeGreaterThan(0);
  });

  it("gives the Scalabrine factor its own lines", () => {
    const scal = makeProfile({ slug: "scal", scalabrineFactor: 2 });
    const star = makeProfile({ slug: "star", ratings: { finishing: 2, midrange: 2, three: 2 } });
    const factorLines = new Set(
      LINES.filter((l) => l.needs?.includes("scalabrineFactor")).map((l) => l.cue),
    );
    let called = 0;
    for (let s = 0; s < 30; s++) {
      const log = playGame(scal, star, s);
      const byI = new Map(narrate(log, { a: "Scal", b: "Star" }).map((p) => [p.i, p.text]));
      for (const e of log.events)
        if (e.tags?.includes("scalabrineFactor") && e.tags.length === 1 && byI.has(e.i)) {
          const line = LINES.find((l) => byI.get(e.i)!.startsWith(l.text.slice(0, 8)));
          if (line?.needs?.includes("scalabrineFactor")) called++;
        }
    }
    expect(factorLines.size).toBeGreaterThanOrEqual(4);
    expect(called).toBeGreaterThan(0);
  });
});
