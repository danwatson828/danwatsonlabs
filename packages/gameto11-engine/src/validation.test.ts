/**
 * Checks against things the model never saw (ADR-016, docs/evals/gameto11-validation.md).
 * Reads the player export and data/gameto11/validation.json, which
 * pipelines/nba/gameto11_validate.py writes: each player's player type, nearest-neighbor comps
 * and peak Game Score. Set VALIDATION_REPORT=<file> to write the numbers out.
 *
 * "Strength" is a player's log-odds of beating the typical player of his own era and position
 * (average skills, his usual opponent's body). Intangibles are set to typical for everyone:
 * they're hand-rated for legends because they're legends, which would leak the answer.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromExport, type ExportedProfile } from "./exported";
import { makeProfile } from "./fixtures";
import { TYPICAL_MENTAL } from "./params";
import type { Profile } from "./types";
import { winProbability } from "./winprob";

const DATA = new URL("../../../data/gameto11/", import.meta.url);
const GAMES = 400;

interface Validation {
  types: { k: number; types: { id: number; size: number; traits: string[] }[] };
  players: Record<string, { type: number; comps: string[]; peakGameScoreZ: number | null }>;
}
type Exported = ExportedProfile & { years: [number, number] };

const validation = JSON.parse(readFileSync(new URL("validation.json", DATA), "utf8")) as Validation;
const exported = readdirSync(new URL("players/", DATA))
  .map((f) => JSON.parse(readFileSync(new URL(`players/${f}`, DATA), "utf8")) as Exported)
  .filter((e) => e.slug !== "scalabrine"); // the joke player
const hallOfFame = new Set(
  readFileSync(new URL("legends.csv", DATA), "utf8")
    .split("\n")
    .filter((line) => line.includes("Hall of Fame"))
    .map((line) => line.split(",")[0]),
);

const plain = (e: Exported): Profile => ({
  ...fromExport(e, "peak"),
  mental: { ...TYPICAL_MENTAL },
});
const logit = (p: number) => {
  const q = Math.min(Math.max(p, 0.5 / GAMES), 1 - 0.5 / GAMES);
  return Math.log(q / (1 - q));
};
const strength = new Map<string, number>();
for (const e of exported) {
  const p = plain(e);
  const typical = makeProfile({
    slug: "typical",
    body: p.opponent,
    opponent: p.opponent,
    field: p.field,
  });
  strength.set(e.slug, logit(winProbability(p, typical, { games: GAMES, seed: 3 }).pA));
}

/** Area under the ROC curve: the chance a random positive outranks a random negative. */
const auc = (scores: number[], labels: boolean[]): number => {
  const order = scores.map((s, i) => [s, i] as const).sort((a, b) => a[0] - b[0]);
  let rankSum = 0;
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
    const rank = (i + j) / 2 + 1; // ties share the average rank
    for (let k = i; k <= j; k++) if (labels[order[k]![1]]) rankSum += rank;
    i = j + 1;
  }
  const pos = labels.filter(Boolean).length;
  const neg = labels.length - pos;
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg);
};

const ranks = (v: number[]): number[] => {
  const order = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(v.length);
  order.forEach(([, i], k) => (r[i] = k));
  return r;
};
const spearman = (a: number[], b: number[]): number => {
  const ra = ranks(a);
  const rb = ranks(b);
  const n = a.length;
  const mean = (n - 1) / 2;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i]! - mean) * (rb[i]! - mean);
    da += (ra[i]! - mean) ** 2;
    db += (rb[i]! - mean) ** 2;
  }
  return num / Math.sqrt(da * db);
};

const report: Record<string, unknown> = {};

describe("V1: the Hall of Fame (ADR-016)", () => {
  // Hall-eligible: done by 2019. The baseline is peak Game Score, the box-score summary the
  // peak window is chosen by. Nothing in the model knows who's in the Hall.
  const eligible = exported.filter(
    (e) => e.years[1] <= 2019 && validation.players[e.slug]?.peakGameScoreZ != null,
  );
  const labels = eligible.map((e) => hallOfFame.has(e.slug));
  const sim = auc(
    eligible.map((e) => strength.get(e.slug)!),
    labels,
  );
  const box = auc(
    eligible.map((e) => validation.players[e.slug]!.peakGameScoreZ!),
    labels,
  );
  const byEra = Object.fromEntries(
    (
      [
        ["1946-1973", 1946, 1973],
        ["1974-1995", 1974, 1995],
        ["1996-2019", 1996, 2019],
      ] as const
    ).map(([name, from, to]) => {
      const m = eligible.map((e) => e.years[0] >= from && e.years[0] <= to);
      const pick = <T>(v: T[]) => v.filter((_, i) => m[i]);
      return [
        name,
        {
          players: pick(eligible).length,
          hallOfFamers: pick(labels).filter(Boolean).length,
          sim: auc(pick(eligible.map((e) => strength.get(e.slug)!)), pick(labels)),
          gameScore: auc(
            pick(eligible.map((e) => validation.players[e.slug]!.peakGameScoreZ!)),
            pick(labels),
          ),
        },
      ];
    }),
  );
  const missed = eligible
    .filter((e) => hallOfFame.has(e.slug))
    .sort((a, b) => strength.get(a.slug)! - strength.get(b.slug)!)
    .slice(0, 8)
    .map((e) => e.slug);
  report.hallOfFame = {
    players: eligible.length,
    hallOfFamers: labels.filter(Boolean).length,
    sim,
    gameScore: box,
    byEra,
    missed,
  };

  // Game Score does better after 1974 (0.92 against 0.88 overall): the Hall rewards passing,
  // team defense and titles, which a game of 1-on-1 doesn't. Where the box score is thinnest,
  // before blocks and steals were counted, the sim does as well or better.
  it("1-on-1 strength picks out Hall of Famers in every era", () => {
    expect(sim).toBeGreaterThan(0.85);
    for (const era of Object.values(byEra)) expect(era.sim).toBeGreaterThan(0.85);
    expect(byEra["1946-1973"]!.sim).toBeGreaterThan(byEra["1946-1973"]!.gameScore - 0.02);
  });
});

describe("V2: comps (ADR-016)", () => {
  // Similar inputs, similar results: a player's strength should track the average of his five
  // nearest neighbors in ratings and size. The biggest gaps are listed in the eval to read.
  const slugs = exported.map((e) => e.slug).filter((s) => validation.players[s]);
  const own = slugs.map((s) => strength.get(s)!);
  const comps = slugs.map((s) => {
    const c = validation.players[s]!.comps.filter((x) => strength.has(x));
    return c.reduce((a, x) => a + strength.get(x)!, 0) / c.length;
  });
  const rho = spearman(own, comps);
  const gaps = slugs
    .map((s, i) => ({ slug: s, strength: own[i]!, comps: comps[i]!, gap: own[i]! - comps[i]! }))
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  const typical = [...gaps].map((g) => Math.abs(g.gap)).sort((a, b) => a - b)[
    Math.floor(gaps.length / 2)
  ]!;
  report.comps = { players: slugs.length, rho, medianGap: typical, biggestGaps: gaps.slice(0, 12) };

  it("a player's strength tracks his comps'", () => {
    expect(rho).toBeGreaterThan(0.8);
  });
});

describe("V3: player types (ADR-016)", () => {
  // Who beats whom by style. Random players would mostly measure quality (a type full of role
  // players loses to a type full of scorers), so each of 60 pairs per cell matches a player of
  // one type with a player of the other whose strength is within 0.25: what's left is style.
  const k = validation.types.k;
  const byType = Array.from({ length: k }, (_, t) =>
    exported.filter((e) => validation.players[e.slug]?.type === t),
  );
  let seed = 11;
  const next = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  const cell = (a: Exported[], b: Exported[], matched: boolean): number => {
    let total = 0;
    let n = 0;
    for (let tries = 0; n < 60 && tries < 2_000; tries++) {
      const x = a[Math.floor(next() * a.length)]!;
      const sx = strength.get(x.slug)!;
      const near = matched ? b.filter((y) => Math.abs(strength.get(y.slug)! - sx) <= 0.25) : b;
      if (near.length === 0) continue;
      const y = near[Math.floor(next() * near.length)]!;
      total += winProbability(plain(x), plain(y), { games: 200, seed: n }).pA;
      n++;
    }
    return total / n;
  };
  const grid = (matched: boolean) =>
    byType.map((a, i) => byType.map((b, j) => (i === j ? 0.5 : cell(a, b, matched))));
  const random = grid(false);
  const matched = grid(true);
  report.types = { k, types: validation.types.types, random, matched };

  it("at equal strength, no player type beats another two games in three", () => {
    for (const row of matched) for (const p of row) expect(p).toBeLessThan(2 / 3);
  });
});

if (process.env.VALIDATION_REPORT) {
  it("writes the report", () => {
    // Per player, for the figures in the write-ups (pipelines/nba/gameto11_figures.py).
    report.players = Object.fromEntries(
      exported.map((e) => [
        e.slug,
        { strength: strength.get(e.slug)!, hallOfFame: hallOfFame.has(e.slug), years: e.years },
      ]),
    );
    writeFileSync(process.env.VALIDATION_REPORT!, JSON.stringify(report, null, 1));
  });
}
