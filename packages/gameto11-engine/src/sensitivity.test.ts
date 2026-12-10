/**
 * Which judgment calls do the targets pin down? (ADR-017, docs/evals/gameto11-sensitivity.md)
 *
 * `measure()` scores every calibration target (C1-C14) and the Hall of Fame check (V1) under
 * whatever PARAMS hold right now; the engine reads PARAMS on every call. In CI one test checks
 * that the harness agrees with the real tests at the shipped settings. The analyses run only
 * when asked, in shards, because each takes minutes:
 *
 *   SENSITIVITY=morris|sample SHARD=0 SHARDS=8 OUT=<file> npx vitest run src/sensitivity.test.ts
 *   SENSITIVITY=point MULT='{"make.skill":1.07}' GAMES=4000 OUT=<file> npx vitest run ...
 *
 * - morris: elementary effects (Morris 1991), 10 trajectories over every judgment weight, each
 *   from half to one and a half times its value. How much does each weight move each target?
 * - sample: 512 Latin hypercube draws of all the weights at once, each from 0.75x to 1.25x.
 *   Which draws pass every target, and how tightly does that pin each weight?
 * - point: one setting (multipliers on the shipped weights), every target and whether it passes.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { averageDefender, offense, spearman, type Offense } from "./calibration";
import { fromExport, type ExportedProfile } from "./exported";
import { AVERAGE_BODY, makeProfile } from "./fixtures";
import { simulateGame } from "./game";
import { PARAMS, TYPICAL_MENTAL } from "./params";
import type { Body, Profile, ShotMix } from "./types";
import { winProbability } from "./winprob";

const DATA = new URL("../../../data/gameto11/", import.meta.url);
type Exported = ExportedProfile & { years: [number, number]; featured: boolean };
const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, DATA), "utf8")) as T;

const all = readdirSync(new URL("players/", DATA)).map((f) => read<Exported>(`players/${f}`));
const bySlug = new Map(all.map((e) => [e.slug, e]));
const get = (slug: string, w: "peak" | "career" = "peak") => fromExport(bySlug.get(slug)!, w);
const FEATURED = all.filter((e) => e.featured && e.slug !== "scalabrine").map((e) => e.slug);
const ref = read<{
  blockPerInch: { perInch: number; from: number };
  players: Record<
    string,
    Record<string, { efg: number | null; efgZ: number | null; tovZ: number | null }>
  >;
}>("calibration.json");
const validation = read<{ players: Record<string, { peakGameScoreZ: number | null }> }>(
  "validation.json",
);
const hallOfFame = new Set(
  readFileSync(new URL("legends.csv", DATA), "utf8")
    .split("\n")
    .filter((l) => l.includes("Hall of Fame"))
    .map((l) => l.split(",")[0]),
);

// ---------------------------------------------------------------------------------------------
// The weights that are judgment, not fitted: every one the model spec or an ADR calls judgment
// or "set with" a target. Paths into PARAMS.

export const WEIGHTS = [
  "turnover.ballSecurity",
  "turnover.quickness",
  "turnover.handleBelow",
  "turnover.handleAbove",
  "moveChoice.signatureBoost",
  "separation.quickness",
  "separation.creation",
  "separation.handleBelow",
  "separation.handleAbove",
  "separation.sag",
  "separation.onBallDefense",
  "separation.reach",
  "block.rimProtection",
  "block.leap",
  "make.skill",
  "make.sizeAtLevel.open",
  "make.signature",
  "make.selfCreation",
  "make.rimLeap",
  "make.postHeight",
  "make.postWeight",
  "make.postStrength",
  "foul.foulDraw",
  "form.sd",
  "mental.fightOffense",
  "mental.fightDefense",
  "mental.clutch",
  "mental.aura",
  "rebound.skill",
  "rebound.leap",
] as const;

type Writable = Record<string, unknown>;
const holder = (path: string): [Writable, string] => {
  const keys = path.split(".");
  let o = PARAMS as unknown as Writable;
  for (const k of keys.slice(0, -1)) o = o[k] as Writable;
  return [o, keys[keys.length - 1]!];
};
const SHIPPED = Object.fromEntries(
  WEIGHTS.map((w) => {
    const [o, k] = holder(w);
    return [w, o[k] as number];
  }),
);
/** Set every weight to its shipped value times its multiplier (1 if not given). */
export function setWeights(mult: Partial<Record<string, number>>): void {
  for (const w of WEIGHTS) {
    const [o, k] = holder(w);
    o[k] = SHIPPED[w]! * (mult[w] ?? 1);
  }
}

// ---------------------------------------------------------------------------------------------
// The targets: each a number and the band it has to land in (model spec, section 6).

export interface Target {
  id: string;
  lo: number;
  hi: number;
  /** How far is far: for reading effects in band widths. */
  scale: number;
}
export const TARGETS: Target[] = [
  { id: "C1 average scoring rate", lo: 0.42, hi: 0.48, scale: 0.06 },
  { id: "C2 shooting rank, featured", lo: 0.65, hi: 1, scale: 0.1 },
  { id: "C2 shooting rank, all", lo: 0.64, hi: 1, scale: 0.1 },
  { id: "C2 shooting slope", lo: 0.25, hi: 1, scale: 0.25 },
  { id: "C2 worst overshoot", lo: -1, hi: 0.2, scale: 0.05 },
  { id: "C3 shot mix gap", lo: 0, hi: 0.05, scale: 0.05 },
  { id: "C4 blocks per inch, ratio", lo: 0.5, hi: 2, scale: 0.5 },
  { id: "C5 turnover rank, featured", lo: 0.7, hi: 1, scale: 0.1 },
  { id: "C5 turnover rank, all", lo: 0.7, hi: 1, scale: 0.1 },
  { id: "C7 Scalabrine's worst", lo: 0.9, hi: 1, scale: 0.05 },
  { id: "C8 Shaq vs Tatum", lo: 0.65, hi: 0.8, scale: 0.075 },
  { id: "C9 worst underdog", lo: 1 / 7, hi: 0.5, scale: 0.05 },
  { id: "C10 shutouts vs a fighter, ratio", lo: 0, hi: 0.6, scale: 0.2 },
  { id: "C10 better vs fighter", lo: 0.5, hi: 1, scale: 0.05 },
  { id: "C11 much better vs legend mind", lo: 0.55, hi: 1, scale: 0.05 },
  { id: "C11 legend mind vs twin", lo: 0.58, hi: 0.72, scale: 0.07 },
  { id: "C12 LeBron vs Garnett", lo: 0.6, hi: 1, scale: 0.05 },
  { id: "C12 LeBron's shutouts", lo: 0, hi: 0.03, scale: 0.015 },
  { id: "C13 SGA vs Towns", lo: 0.52, hi: 0.65, scale: 0.065 },
  { id: "C14 guard body vs center body", lo: 1 / 3, hi: 0.5, scale: 0.08 },
];

const REAL_POINTS: [number, number] = [2, 3];
const rows = all
  .filter((e) => e.slug !== "scalabrine")
  .flatMap((e) =>
    (["peak", "career"] as const).map((window) => ({
      e,
      window,
      profile: fromExport(e, window),
      real: ref.players[e.slug]?.[window],
    })),
  );
const eligible = all.filter(
  (e) => e.years[1] <= 2019 && validation.players[e.slug]?.peakGameScoreZ != null,
);

const auc = (scores: number[], labels: boolean[]): number => {
  let wins = 0;
  let pairs = 0;
  const pos = scores.filter((_, i) => labels[i]);
  const neg = scores.filter((_, i) => !labels[i]).sort((a, b) => a - b);
  for (const s of pos) {
    let lo = 0;
    let hi = neg.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (neg[mid]! < s) lo = mid + 1;
      else hi = mid;
    }
    let ties = 0;
    while (lo + ties < neg.length && neg[lo + ties] === s) ties++;
    wins += lo + ties / 2;
    pairs += neg.length;
  }
  return wins / pairs;
};

/** Every target's number, and the Hall of Fame AUC, at the current PARAMS. */
export function measure(games = 1_000): Record<string, number> {
  const wp = (a: Profile, b: Profile, seed: number, n = games) =>
    winProbability(a, b, { games: n, seed });
  const out: Record<string, number> = {};

  // C1: two average players.
  let scores = 0;
  let possessions = 0;
  const avg = makeProfile();
  const avg2 = makeProfile({ slug: "avg2" });
  for (let g = 0; g < 2 * games; g++) {
    const r = simulateGame(avg, avg2, g, g % 2 ? "a" : "b");
    scores += r.scoringPossessions[0] + r.scoringPossessions[1];
    possessions += r.possessions;
  }
  out["C1 average scoring rate"] = scores / possessions;

  // C2-C5: exact expected values against each player's usual opponent.
  const sims = rows.map((r) => {
    const d = averageDefender(r.profile.opponent);
    const boxView = { ...r.profile, body: { ...r.profile.body, handle: AVERAGE_BODY.handle } };
    return { ...r, box: offense(boxView, d, REAL_POINTS), d };
  });
  const rank = (
    set: typeof sims,
    sim: (o: Offense) => number,
    real: (r: (typeof sims)[0]) => number | null | undefined,
  ) => {
    const p = set.filter((r) => real(r) != null);
    return spearman(
      p.map((r) => sim(r.box)),
      p.map((r) => real(r)!),
    );
  };
  const feat = sims.filter((r) => r.e.featured);
  out["C2 shooting rank, featured"] = rank(
    feat,
    (o) => o.pointsPerShot,
    (r) => r.real?.efgZ,
  );
  out["C2 shooting rank, all"] = rank(
    sims,
    (o) => o.pointsPerShot,
    (r) => r.real?.efgZ,
  );
  const efg = sims.filter((r) => r.real?.efg != null);
  const xs = efg.map((r) => r.real!.efg!);
  const ys = efg.map((r) => r.box.pointsPerShot / 2);
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = ys.reduce((s, y) => s + y, 0) / ys.length;
  out["C2 shooting slope"] =
    xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) /
    xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  out["C2 worst overshoot"] = Math.max(
    ...efg.filter((r) => r.e.featured).map((r) => r.box.pointsPerShot / 2 - r.real!.efg!),
  );
  const KINDS: (keyof ShotMix)[] = ["rim", "post", "floater", "mid", "three"];
  out["C3 shot mix gap"] = Math.max(
    ...sims.map((r) => {
      const o = { ...r.profile, signatureMoves: [] };
      const s = offense(o, r.d).shares;
      return Math.max(...KINDS.map((k) => Math.abs(s[k] - o.shotMix[k])));
    }),
  );
  const shooter = makeProfile();
  const blockers = rows
    .filter((r) => r.window === "career" && r.e.career.seasons[0] >= ref.blockPerInch.from)
    .map((r) => ({ h: r.profile.body.heightIn, b: offense(shooter, r.profile).blocksPerRim }));
  const mh = blockers.reduce((s, p) => s + p.h, 0) / blockers.length;
  const mb = blockers.reduce((s, p) => s + p.b, 0) / blockers.length;
  const slope =
    blockers.reduce((s, p) => s + (p.h - mh) * (p.b - mb), 0) /
    blockers.reduce((s, p) => s + (p.h - mh) ** 2, 0) /
    mb;
  out["C4 blocks per inch, ratio"] = slope / ref.blockPerInch.perInch;
  out["C5 turnover rank, featured"] = rank(
    feat,
    (o) => o.turnover,
    (r) => r.real?.tovZ,
  );
  out["C5 turnover rank, all"] = rank(
    sims,
    (o) => o.turnover,
    (r) => r.real?.tovZ,
  );

  // C7-C14: games.
  const scal = (w: "peak" | "career") => get("scalabrine", w);
  let worstScal = 1;
  for (const sw of ["peak", "career"] as const)
    for (const s of FEATURED)
      for (const w of ["peak", "career"] as const)
        worstScal = Math.min(worstScal, wp(scal(sw), get(s, w), 7, games / 2).pA);
  out["C7 Scalabrine's worst"] = worstScal;
  out["C8 Shaq vs Tatum"] = wp(get("shaq"), get("jayson-tatum"), 11).pA;
  const stars = [...FEATURED, "jayson-tatum"];
  let worst = 0.5;
  for (let i = 0; i < stars.length; i++)
    for (let j = i + 1; j < stars.length; j++) {
      const a = get(stars[i]!);
      const b = get(stars[j]!);
      let p = wp(a, b, 5, games / 2).pA;
      // As in the real test: the least of 153 noisy pairs reads low, so a close one is recounted.
      if (Math.min(p, 1 - p) < 0.17) p = wp(a, b, 5, 10 * games).pA;
      worst = Math.min(worst, p, 1 - p);
    }
  out["C9 worst underdog"] = worst;
  const better = makeProfile({ slug: "better", ratings: { finishing: 1, midrange: 1, three: 1 } });
  const fighter = makeProfile({ slug: "fighter", mental: { competitiveness: 99 } });
  const vsTypical = wp(better, makeProfile(), 4, 4 * games);
  const vsFighter = wp(better, fighter, 4, 4 * games);
  out["C10 shutouts vs a fighter, ratio"] = vsFighter.shutouts[0] / vsTypical.shutouts[0];
  out["C10 better vs fighter"] = vsFighter.pA;
  const legend = makeProfile({
    slug: "legend",
    mental: { competitiveness: 99, clutch: 99, aura: 99 },
  });
  const much = makeProfile({
    slug: "much",
    ratings: { finishing: 2, midrange: 2, three: 2, creation: 1 },
  });
  out["C11 much better vs legend mind"] = wp(much, legend, 6).pA;
  out["C11 legend mind vs twin"] = wp(legend, makeProfile(), 6).pA;
  const lk = wp(get("lebron"), get("kevin-garnett"), 12);
  out["C12 LeBron vs Garnett"] = lk.pA;
  out["C12 LeBron's shutouts"] = lk.shutouts[0];
  out["C13 SGA vs Towns"] = wp(get("shai-gilgeous-alexander"), get("karl-anthony-towns"), 13).pA;
  const same = { firstStep: 50, lateralQuickness: 50, vertical: 50, strength: 50, handle: 50 };
  const sga = get("shai-gilgeous-alexander");
  const kat = get("karl-anthony-towns");
  const body = (slug: string, p: Profile) =>
    makeProfile({
      slug,
      body: { ...p.opponent, ...same } as Body,
      opponent: p.opponent,
      field: p.field,
    });
  out["C14 guard body vs center body"] = wp(
    body("guard", sga),
    body("center", kat),
    14,
    4 * games,
  ).pA;

  // V1: the Hall of Fame, intangibles neutral (ADR-016).
  const strength = eligible.map((e) => {
    const p = { ...fromExport(e, "peak"), mental: { ...TYPICAL_MENTAL } };
    const typical = makeProfile({
      slug: "typical",
      body: p.opponent,
      opponent: p.opponent,
      field: p.field,
    });
    return wp(p, typical, 3, Math.max(100, games / 5)).pA;
  });
  out["V1 Hall of Fame AUC"] = auc(
    strength,
    eligible.map((e) => hallOfFame.has(e.slug)),
  );
  return out;
}

export const passes = (m: Record<string, number>): Record<string, boolean> =>
  Object.fromEntries(TARGETS.map((t) => [t.id, m[t.id]! > t.lo && m[t.id]! < t.hi]));

// ---------------------------------------------------------------------------------------------

const mode = process.env.SENSITIVITY;

describe.skipIf(mode !== undefined)("sensitivity harness (ADR-017)", () => {
  it("agrees with the real tests at the shipped settings", () => {
    setWeights({});
    const m = measure(400);
    const failed = Object.entries(passes(m)).filter(([, ok]) => !ok);
    expect(failed, JSON.stringify(m)).toEqual([]);
  }, 120_000);
});

/** A seeded uniform stream (so shards agree on the design). */
function stream(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Fisher-Yates: a uniform random permutation of 0..n-1. */
function permutation(n: number, u: () => number): number[] {
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(u() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  return p;
}

/** Morris trajectories on a 4-level grid over [0.5, 1.5] times each weight, Δ = 2/3. */
export function morrisDesign(
  r: number,
  seed = 1,
): { mult: Record<string, number>; moved: string | null }[][] {
  const u = stream(seed);
  const k = WEIGHTS.length;
  const levels = [0, 1 / 3, 2 / 3, 1];
  const delta = 2 / 3;
  return Array.from({ length: r }, () => {
    const x = WEIGHTS.map(() => levels[Math.floor(u() * 2)]!); // 0 or 1/3, so +Δ stays on the grid
    const order = permutation(k, u);
    const dir = WEIGHTS.map(() => (u() < 0.5 ? 1 : -1));
    for (let i = 0; i < k; i++) if (dir[i]! < 0) x[i] = x[i]! + delta; // start high, step down
    const toMult = (v: number[]) => Object.fromEntries(WEIGHTS.map((w, i) => [w, 0.5 + v[i]!]));
    const steps = [{ mult: toMult(x), moved: null as string | null }];
    for (const i of order) {
      x[i] = x[i]! + dir[i]! * delta;
      steps.push({ mult: toMult(x), moved: WEIGHTS[i]! });
    }
    return steps;
  });
}

/** Latin hypercube over [0.75, 1.25] times each weight. */
export function sampleDesign(n: number, seed = 2): Record<string, number>[] {
  const u = stream(seed);
  const cols = WEIGHTS.map(() => {
    return permutation(n, u).map((p) => 0.75 + (0.5 * (p + u())) / n);
  });
  return Array.from({ length: n }, (_, i) =>
    Object.fromEntries(WEIGHTS.map((w, j) => [w, cols[j]![i]!])),
  );
}

describe.runIf(mode === "point")("sensitivity at one setting", () => {
  it("measures", () => {
    const mult = JSON.parse(process.env.MULT ?? "{}") as Record<string, number>;
    setWeights(mult);
    const y = measure(Number(process.env.GAMES ?? 1_000));
    setWeights({});
    writeFileSync(process.env.OUT!, JSON.stringify({ mode, mult, y, passes: passes(y) }));
  }, 3_600_000);
});

describe.runIf(mode === "morris" || mode === "sample")("sensitivity run", () => {
  it(
    `${mode}`,
    () => {
      const shard = Number(process.env.SHARD ?? 0);
      const shards = Number(process.env.SHARDS ?? 1);
      const games = Number(process.env.GAMES ?? 1_000);
      const results: unknown[] = [];
      if (mode === "morris") {
        const design = morrisDesign(Number(process.env.TRAJECTORIES ?? 10));
        design.forEach((steps, t) => {
          if (t % shards !== shard) return;
          const ys = steps.map((s) => {
            setWeights(s.mult);
            return measure(games);
          });
          results.push({ trajectory: t, steps: steps.map((s, i) => ({ ...s, y: ys[i] })) });
        });
      } else {
        const design = sampleDesign(Number(process.env.SAMPLES ?? 512));
        design.forEach((mult, i) => {
          if (i % shards !== shard) return;
          setWeights(mult);
          results.push({ i, mult, y: measure(games) });
        });
      }
      setWeights({});
      writeFileSync(process.env.OUT!, JSON.stringify({ mode, shard, shards, games, results }));
    },
    24 * 3_600_000,
  );
});
