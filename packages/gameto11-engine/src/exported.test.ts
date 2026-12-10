import { describe, expect, it } from "vitest";
import bill_russellJson from "../../../data/gameto11/players/bill-russell.json";
import birdJson from "../../../data/gameto11/players/bird.json";
import curryJson from "../../../data/gameto11/players/curry.json";
import duncanJson from "../../../data/gameto11/players/duncan.json";
import durantJson from "../../../data/gameto11/players/durant.json";
import giannisJson from "../../../data/gameto11/players/giannis.json";
import hakeemJson from "../../../data/gameto11/players/hakeem.json";
import jokicJson from "../../../data/gameto11/players/jokic.json";
import jordanJson from "../../../data/gameto11/players/jordan.json";
import kareemJson from "../../../data/gameto11/players/kareem.json";
import kobeJson from "../../../data/gameto11/players/kobe.json";
import lebronJson from "../../../data/gameto11/players/lebron.json";
import magicJson from "../../../data/gameto11/players/magic.json";
import shaqJson from "../../../data/gameto11/players/shaq.json";
import wiltJson from "../../../data/gameto11/players/wilt.json";
import scalabrineJson from "../../../data/gameto11/players/scalabrine.json";
import tatumJson from "../../../data/gameto11/players/jayson-tatum.json";
import garnettJson from "../../../data/gameto11/players/kevin-garnett.json";
import sgaJson from "../../../data/gameto11/players/shai-gilgeous-alexander.json";
import townsJson from "../../../data/gameto11/players/karl-anthony-towns.json";
import { fromExport, type ExportedProfile } from "./exported";
import { makeProfile } from "./fixtures";
import type { Window } from "./types";
import { winProbability } from "./winprob";

const FILES: Record<string, unknown> = {
  "bill-russell": bill_russellJson,
  bird: birdJson,
  curry: curryJson,
  duncan: duncanJson,
  durant: durantJson,
  giannis: giannisJson,
  hakeem: hakeemJson,
  jokic: jokicJson,
  jordan: jordanJson,
  kareem: kareemJson,
  kobe: kobeJson,
  lebron: lebronJson,
  magic: magicJson,
  shaq: shaqJson,
  wilt: wiltJson,
  scalabrine: scalabrineJson,
};
const load = (slug: string) => FILES[slug] as ExportedProfile;
const FEATURED = Object.keys(FILES).filter((s) => s !== "scalabrine");
const WINDOWS: Window[] = ["peak", "career"];

describe("fromExport", () => {
  it("maps a real export to an engine profile for each window", () => {
    const j = load("jordan");
    const peak = fromExport(j, "peak");
    expect(peak.slug).toBe("jordan");
    expect(peak.window).toBe("peak");
    expect(peak.body.heightIn).toBe(j.body.heightIn.v);
    expect(peak.ratings.creation).toBe(j.peak.ratings.creation.z);
    expect(peak.sd.wingspanIn).toBe(j.body.wingspanIn.sd);
    expect(peak.signatureMoves).toEqual(j.signatureMoves.map((m) => m.move));
    expect(
      peak.shotMix.rim +
        peak.shotMix.post +
        peak.shotMix.floater +
        peak.shotMix.mid +
        peak.shotMix.three,
    ).toBeCloseTo(1, 2);
    expect(fromExport(j, "career").ratings.creation).toBe(j.career.ratings.creation.z);
  });

  it("adds a player's skill boost to every rating, in the good direction", () => {
    const raw = load("scalabrine");
    const boost = raw.skillBoost!;
    expect(boost).toBeGreaterThan(0);
    const p = fromExport(raw, "peak");
    expect(p.ratings.three).toBeCloseTo(raw.peak.ratings.three.z + boost, 12);
    expect(p.ratings.foulProne).toBeCloseTo(raw.peak.ratings.foulProne.z - boost, 12);
    // Nobody else has one.
    for (const s of FEATURED) expect(load(s).skillBoost).toBeUndefined();
  });

  it("real profiles play a game", () => {
    const r = winProbability(
      fromExport(load("jordan"), "peak"),
      fromExport(load("lebron"), "peak"),
      {
        games: 500,
        seed: 1,
      },
    );
    expect(r.pA).toBeGreaterThan(0);
    expect(r.pA).toBeLessThan(1);
  });
});

describe("C8: matchups people know", () => {
  // Shaq can't dribble or shoot away from the rim, so a skilled wing wins some (review, 0.4.0;
  // second review: "91% is too high"; third: "Shaq should win only 75% vs Tatum"). The floor
  // went from 70% to 65% in 0.7.0, the price of C13: speed and shot creation help Tatum too.
  it("Shaq beats Tatum about two to three times in four", () => {
    const p = winProbability(
      fromExport(load("shaq"), "peak"),
      fromExport(tatumJson as unknown as ExportedProfile, "peak"),
      { games: 4_000, seed: 11 },
    ).pA;
    expect(p).toBeGreaterThan(0.65);
    expect(p).toBeLessThan(0.8);
  });

  // Third review: "Super stars should always win some games" (model 0.5.0, game-day form). One
  // in six until 0.7.0; one in seven since, when shot creation made Hakeem harder for Russell.
  // 1,000 games is ±0.011, so a pair that looks close gets a 10,000-game recount: Russell vs
  // Hakeem is 0.16 over 20,000 games but drew 0.141 from seed 5's first 1,000 (ADR-016).
  it("every featured player wins at least one game in seven against any other", () => {
    const stars = [...FEATURED, "jayson-tatum"];
    const get = (s: string) =>
      fromExport(
        s === "jayson-tatum" ? (tatumJson as unknown as ExportedProfile) : load(s),
        "peak",
      );
    let worst: [string, number] = ["", 1];
    for (let i = 0; i < stars.length; i++)
      for (let j = i + 1; j < stars.length; j++) {
        const a = get(stars[i]!);
        const b = get(stars[j]!);
        let p = winProbability(a, b, { games: 1_000, seed: 5 }).pA;
        if (Math.min(p, 1 - p) < 0.17) p = winProbability(a, b, { games: 10_000, seed: 5 }).pA;
        const under = Math.min(p, 1 - p);
        if (under < worst[1]) worst = [`${stars[i]} vs ${stars[j]}`, under];
      }
    expect(worst[1], worst[0]).toBeGreaterThan(1 / 7);
  });
});

// Review of 0.5.0: "LeBron should beat KG, but probably never 11-0 cuz he's too competitive."
describe("C12: real mental ratings (ADR-013)", () => {
  const kg = garnettJson as unknown as ExportedProfile;
  const plain = (p: ExportedProfile): ExportedProfile => ({ ...p, mental: undefined });
  const lebron = load("lebron");
  const run = (a: ExportedProfile, b: ExportedProfile) =>
    winProbability(fromExport(a, "peak"), fromExport(b, "peak"), { games: 10_000, seed: 12 });

  it("every featured player is rated, and the file's notes come along", () => {
    for (const s of [...FEATURED, "scalabrine"]) {
      const m = load(s).mental;
      expect(m, s).toBeDefined();
      expect(m!.note, s).toBeTruthy();
    }
    expect(kg.mental!.competitiveness).toBeGreaterThan(95);
  });

  it("LeBron beats KG, but almost never 11-0", () => {
    const before = run(plain(lebron), plain(kg));
    const after = run(lebron, kg);
    expect(after.pA).toBeGreaterThan(0.6);
    expect(after.shutouts[0]).toBeLessThan(0.03);
    expect(after.shutouts[0]).toBeLessThan(before.shutouts[0] / 2);
  });
});

// Review of 0.6.0: "SGA losing 66/100 to KAT is wild. SGA is a league MVP who scores 30+. KAT
// is good, but he's not as athletic as SGA." Then: "The answer needs to be kinda both."
describe("C13: speed and shot creation (ADR-014)", () => {
  it("peak Gilgeous-Alexander beats peak Towns more often than not", () => {
    const p = winProbability(
      fromExport(sgaJson as unknown as ExportedProfile, "peak"),
      fromExport(townsJson as unknown as ExportedProfile, "peak"),
      { games: 10_000, seed: 13 },
    ).pA;
    expect(p).toBeGreaterThan(0.52);
    expect(p).toBeLessThan(0.65);
  });
});

// Review of 0.7.0: "We're giving too much weight to height." Real defenses hunt bigs on
// switches, because they don't stop guards one-on-one.
describe("C14: height alone (ADR-015)", () => {
  // Today's average guard's and center's bodies, with the same athleticism and skills: only
  // height, length and weight differ. 33% in 0.7.0, 0.376 in 0.8.0. Fixing position labels
  // (108 players listed at the wrong position) made today's average center 0.8" taller and 4 lb
  // heavier, the same model gives 0.346, and the bar is what this test's name always said.
  // Three seeds, because one seed passed or failed on its draw (ADR-016).
  it("a guard's body beats a center's more than a third of the time, all else equal", () => {
    const sga = (sgaJson as unknown as ExportedProfile).peak;
    const kat = (townsJson as unknown as ExportedProfile).peak;
    const same = { firstStep: 50, lateralQuickness: 50, vertical: 50, strength: 50, handle: 50 };
    const average = (slug: string, w: typeof sga) =>
      makeProfile({ slug, body: { ...w.opponent, ...same }, opponent: w.opponent, field: w.field });
    const p =
      [14, 15, 16]
        .map(
          (seed) =>
            winProbability(average("guard", sga), average("center", kat), { games: 10_000, seed })
              .pA,
        )
        .reduce((a, b) => a + b) / 3;
    expect(p).toBeGreaterThan(1 / 3);
    expect(p).toBeLessThan(0.5);
  });
});

describe('C7: Scalabrine (PRD, "Scalabrine")', () => {
  it("wins at least 90% against every featured player, peak and career", () => {
    const worst: [string, number][] = [];
    for (const sw of WINDOWS)
      for (const slug of FEATURED)
        for (const w of WINDOWS) {
          const p = winProbability(fromExport(load("scalabrine"), sw), fromExport(load(slug), w), {
            games: 1_000,
            seed: 7,
          }).pA;
          worst.push([`${sw} vs ${slug} ${w}`, p]);
        }
    worst.sort((x, y) => x[1] - y[1]);
    expect(worst[0]![1], worst[0]![0]).toBeGreaterThanOrEqual(0.9);
  });

  it("against himself is a fair fight", () => {
    const s = fromExport(load("scalabrine"), "peak");
    const p = winProbability(
      s,
      { ...s, window: "career" as const, slug: "scalabrine-2" },
      {
        games: 4_000,
        seed: 3,
      },
    ).pA;
    expect(Math.abs(p - 0.5)).toBeLessThan(0.03);
  });
});
