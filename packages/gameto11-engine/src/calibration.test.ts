/**
 * Calibration targets C2 to C5 (model spec, section 6) against real numbers from the database
 * (data/gameto11/calibration.json, from pipelines/nba/gameto11_reference.py). Featured players
 * carry the targets; every other player in the pool is measured too and reported in
 * docs/evals/gameto11-v0.md. Set CALIBRATION_REPORT=<file> to write the numbers out.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { averageDefender, offense, spearman, type Offense } from "./calibration";
import { fromExport, type ExportedProfile } from "./exported";
import { AVERAGE_BODY, makeProfile } from "./fixtures";
import type { Body, Profile, ShotMix, Window } from "./types";

const DATA = new URL("../../../data/gameto11/", import.meta.url);

interface Reference {
  blockPerInch: { perInch: number; seasons: number; from: number };
  avgBody: Record<string, Record<string, Body>>;
  players: Record<
    string,
    Record<Window, { efgZ: number | null; tsZ: number | null; tovZ: number | null }>
  >;
}

const ref = JSON.parse(readFileSync(new URL("calibration.json", DATA), "utf8")) as Reference;
const files = readdirSync(new URL("players/", DATA)).filter((f) => f.endsWith(".json"));
const exported = files.map(
  (f) => JSON.parse(readFileSync(new URL(`players/${f}`, DATA), "utf8")) as ExportedProfile,
);

interface Row {
  slug: string;
  window: Window;
  featured: boolean;
  profile: Profile;
  defenderBody: Body;
  sim: Offense;
  efgZ: number | null;
  tovZ: number | null;
}

/** Real point values, to compare with real field-goal efficiency (the game's are 1s and 2s). */
const REAL_POINTS: [number, number] = [2, 3];

// Scalabrine is tuned on his own target (C7) and would sit far off every chart here.
const rows: Row[] = exported
  .filter((p) => p.slug !== "scalabrine")
  .flatMap((p) =>
    (["peak", "career"] as const).map((window) => {
      const profile = fromExport(p, window);
      const body = ref.avgBody[p[window].era]?.[p.position[0]!] ?? AVERAGE_BODY;
      const real = ref.players[p.slug]?.[window];
      return {
        slug: p.slug,
        window,
        featured: p.featured,
        profile,
        defenderBody: body,
        sim: offense(profile, averageDefender(body), REAL_POINTS),
        efgZ: real?.efgZ ?? null,
        tovZ: real?.tovZ ?? null,
      };
    }),
  );
const featured = rows.filter((r) => r.featured);

function rankCheck(set: Row[], sim: (r: Row) => number, real: (r: Row) => number | null) {
  const pairs = set.filter((r) => real(r) !== null);
  return {
    rho: spearman(
      pairs.map(sim),
      pairs.map((r) => real(r)!),
    ),
    n: pairs.length,
  };
}

// Effective FG%, not true shooting: the game has no free throws (a foul keeps the ball).
const c2 = {
  featured: rankCheck(
    featured,
    (r) => r.sim.pointsPerShot,
    (r) => r.efgZ,
  ),
  all: rankCheck(
    rows,
    (r) => r.sim.pointsPerShot,
    (r) => r.efgZ,
  ),
};
// Fewer turnovers is better on both sides, so the ranks should agree directly.
const c5 = {
  featured: rankCheck(
    featured,
    (r) => r.sim.turnover,
    (r) => r.tovZ,
  ),
  all: rankCheck(
    rows,
    (r) => r.sim.turnover,
    (r) => r.tovZ,
  ),
};

const KINDS: (keyof ShotMix)[] = ["rim", "post", "floater", "mid", "three"];
const mixGap = (r: Row) =>
  Math.max(...KINDS.map((k) => Math.abs(r.sim.shares[k] - r.profile.shotMix[k])));
// Signature moves aside (they're meant to pull the mix toward them), against two defenders:
// one with no edge at all (the same body, quick enough to match the first step, average
// skills), and the average defender of the player's era and position.
const noSignature = (r: Row): Profile => ({ ...r.profile, signatureMoves: [] });
const gapVs = (r: Row, d: Profile) => {
  const o = noSignature(r);
  return mixGap({ ...r, profile: o, sim: offense(o, d) });
};
const noEdge = (r: Row) =>
  gapVs(r, averageDefender({ ...r.profile.body, lateralQuickness: r.profile.body.firstStep }));
const vsAverage = rows.map((r) => gapVs(r, averageDefender(r.defenderBody))).sort((p, q) => p - q);
const c3 = {
  worstNoEdge: Math.max(...rows.map(noEdge)),
  vsAverage: {
    median: vsAverage[Math.floor(vsAverage.length / 2)]!,
    worst: vsAverage[vsAverage.length - 1]!,
    shareOver5: vsAverage.filter((g) => g > 0.05).length / vsAverage.length,
  },
};

// C4: an average shooter against every real player since blocks were recorded. Their rim
// protection ratings ride along, as height and shot-blocking go together in the real numbers.
function blockSlope(defenders: Profile[]): number {
  const shooter = makeProfile();
  const pts = defenders.map((d) => ({ h: d.body.heightIn, b: offense(shooter, d).blocksPerRim }));
  const mh = pts.reduce((s, p) => s + p.h, 0) / pts.length;
  const mb = pts.reduce((s, p) => s + p.b, 0) / pts.length;
  const num = pts.reduce((s, p) => s + (p.h - mh) * (p.b - mb), 0);
  return num / pts.reduce((s, p) => s + (p.h - mh) ** 2, 0) / mb;
}
const sizeAlone = (dh: number) =>
  offense(
    makeProfile(),
    averageDefender({
      ...AVERAGE_BODY,
      heightIn: AVERAGE_BODY.heightIn + dh,
      wingspanIn: AVERAGE_BODY.wingspanIn + dh,
      standingReachIn: AVERAGE_BODY.standingReachIn + dh * 1.33,
    }),
  ).blocksPerRim;
const c4 = {
  simPerInch: blockSlope(
    rows
      .filter((r) => r.window === "career" && r.profile.slug !== "scalabrine")
      .filter(
        (r) => exported.find((p) => p.slug === r.slug)!.career.seasons[0] >= ref.blockPerInch.from,
      )
      .map((r) => r.profile),
  ),
  sizeAlonePerInch: (sizeAlone(3) - sizeAlone(-3)) / (6 * sizeAlone(0)),
  realPerInch: ref.blockPerInch.perInch,
};

if (process.env.CALIBRATION_REPORT) {
  const top = [...featured]
    .filter((r) => r.window === "peak")
    .sort((p, q) => q.sim.pointsPerShot - p.sim.pointsPerShot)
    .map((r) => ({
      slug: r.slug,
      pointsPerShot: +r.sim.pointsPerShot.toFixed(3),
      efgZ: r.efgZ,
      turnover: +r.sim.turnover.toFixed(3),
      tovZ: r.tovZ,
      mixGap: +mixGap(r).toFixed(3),
    }));
  writeFileSync(
    process.env.CALIBRATION_REPORT,
    JSON.stringify({ c2, c3, c4, c5, featured: top }, null, 2),
  );
}

describe("calibration against real numbers (model spec, section 6)", () => {
  it("C2: points per shot rank like real era-relative effective FG%", () => {
    expect(c2.featured.n).toBeGreaterThanOrEqual(28);
    expect(c2.featured.rho).toBeGreaterThanOrEqual(0.65);
    expect(c2.all.rho).toBeGreaterThanOrEqual(0.65);
  });

  it("C3: with no matchup edge, the shot mix stays within 5 points of the real one", () => {
    expect(c3.worstNoEdge).toBeLessThanOrEqual(0.05);
  });

  it("C4: blocks rise with the defender's size, about as fast as in real games", () => {
    expect(c4.sizeAlonePerInch).toBeGreaterThan(0);
    expect(c4.simPerInch / c4.realPerInch).toBeGreaterThan(0.5);
    expect(c4.simPerInch / c4.realPerInch).toBeLessThan(2);
  });

  it("C5: turnovers rank like real turnover ratios", () => {
    expect(c5.featured.n).toBeGreaterThanOrEqual(20);
    expect(c5.featured.rho).toBeGreaterThanOrEqual(0.7);
    expect(c5.all.rho).toBeGreaterThanOrEqual(0.7);
  });
});
