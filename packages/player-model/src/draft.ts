/**
 * What a draft pick is worth (docs/evals/draft-value-v0.md).
 *
 * 1. The slot curve: what each slot has produced in its first four seasons (the rookie-scale
 *    contract, CBA Art. VIII §1(a)), priced at today's market and net of the rookie salary.
 *    Raw slot averages are noisy (about 20 drafts each), so they're smoothed across nearby
 *    slots and forced never to rise with a later pick.
 * 2. Where a team will pick: this season from the season simulation's runs, later seasons by
 *    letting each team's record drift back toward .500 at the rate history shows.
 * 3. Who gets each pick: every run's draft order goes through the pick terms
 *    (@dwl/cba-rules resolveDraft), so protections, swaps and "more favorable of" pools are
 *    priced by how often each outcome happens.
 */
import {
  draftOrder,
  resolveDraft,
  type DraftOrder,
  type DraftPick,
  type Standing,
} from "@dwl/cba-rules";
import { rng } from "./sim";

// ── Smoothing ───────────────────────────────────────────────────────────────────────────────

/** Gaussian-kernel average of `ys` (weighted by `ns`); bandwidth may grow along the list. */
export function kernelSmooth(
  ys: readonly number[],
  ns: readonly number[],
  bandwidth: (i: number) => number,
): number[] {
  return ys.map((_, i) => {
    const h = bandwidth(i);
    let num = 0;
    let den = 0;
    for (let j = 0; j < ys.length; j++) {
      const w = ns[j]! * Math.exp(-((i - j) ** 2) / (2 * h * h));
      num += w * ys[j]!;
      den += w;
    }
    return den > 0 ? num / den : 0;
  });
}

/** Weighted least-squares fit that never rises (pool adjacent violators). */
export function nonIncreasing(ys: readonly number[], ns: readonly number[]): number[] {
  const blocks: { sum: number; n: number; len: number }[] = [];
  ys.forEach((y, i) => {
    const n = Math.max(ns[i]!, 1e-9);
    blocks.push({ sum: y * n, n, len: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]!;
      const a = blocks[blocks.length - 2]!;
      if (a.sum / a.n >= b.sum / b.n) break;
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, n: a.n + b.n, len: a.len + b.len });
    }
  });
  return blocks.flatMap((b) => new Array<number>(b.len).fill(b.sum / b.n));
}

// ── The slot curve ──────────────────────────────────────────────────────────────────────────

export interface HistoryPick {
  year: number;
  pick: number;
  /** [games, Game Score per game] for each of the first four seasons. */
  seasons: [number, number][];
}

export interface CurveOptions {
  /** Market salary for a full season at a Game Score per game. */
  worth: (gameScore: number) => number;
  /** What the pick is paid in contract year `year` (0-3). */
  salary: (pick: number, year: number) => number;
  /** Whether that year's salary is owed even if he's cut (first-rounders' first two years). */
  guaranteed: (pick: number, year: number) => boolean;
  /** Game Score per game of a starter (about the 150th best) and a rotation player (240th). */
  starter: number;
  rotation: number;
  fullSeason?: number;
}

export interface SlotValue {
  slot: number;
  /** Drafts behind this slot. */
  n: number;
  /** Market value of four seasons minus their salary, smoothed. */
  surplus: number;
  /** Market value of four seasons, smoothed. */
  worth: number;
  /** Game Score per game in each season, averaged over everyone taken there (zeros included). */
  gameScore: number[];
  /** Share who were starters (or rotation players) in season 3 or 4, with 41+ games. */
  starter: number;
  rotation: number;
  /** Share who played under 100 games in four seasons. */
  bust: number;
  /** Unsmoothed surplus, for checking. */
  raw: number;
}

const ROUND = 30;
const bandwidth = (i: number) => 1.2 + 0.12 * (i % ROUND);

/**
 * The value of each slot from past drafts. A season is worth the market salary for its Game
 * Score, scaled by games played. Salary is charged in full in guaranteed years; in option years
 * the team keeps him only if he's worth it, so those years can't lose money.
 */
export function draftValueCurve(history: readonly HistoryPick[], o: CurveOptions): SlotValue[] {
  const full = o.fullSeason ?? 82;
  const slots = 2 * ROUND;
  const acc = Array.from({ length: slots }, () => ({
    n: 0,
    surplus: 0,
    worth: 0,
    gs: [0, 0, 0, 0],
    starter: 0,
    rotation: 0,
    bust: 0,
  }));
  for (const p of history) {
    const a = acc[p.pick - 1];
    if (!a) continue;
    a.n++;
    let games = 0;
    p.seasons.forEach(([g, gs], y) => {
      const worth = g > 0 ? o.worth(gs) * Math.min(1, g / full) : 0;
      const pay = o.salary(p.pick, y);
      a.worth += worth;
      a.surplus += o.guaranteed(p.pick, y) ? worth - pay : Math.max(0, worth - pay);
      a.gs[y]! += gs;
      games += g;
    });
    const late = p.seasons.slice(2);
    if (late.some(([g, gs]) => g >= 41 && gs >= o.starter)) a.starter++;
    if (late.some(([g, gs]) => g >= 41 && gs >= o.rotation)) a.rotation++;
    if (games < 100) a.bust++;
  }
  const mean = (k: "surplus" | "worth" | "starter" | "rotation" | "bust") =>
    acc.map((a) => (a.n ? a[k] / a.n : 0));
  const ns = acc.map((a) => a.n);
  const smooth = (ys: number[]) => {
    const out: number[] = [];
    for (let r = 0; r < 2; r++) {
      const y = ys.slice(r * ROUND, (r + 1) * ROUND);
      const n = ns.slice(r * ROUND, (r + 1) * ROUND);
      out.push(...nonIncreasing(kernelSmooth(y, n, bandwidth), n));
    }
    return out;
  };
  const surplus = smooth(mean("surplus"));
  const worth = smooth(mean("worth"));
  const starter = smooth(mean("starter"));
  const rotation = smooth(mean("rotation"));
  // Busts rise with the slot: smooth the share who weren't busts.
  const notBust = smooth(mean("bust").map((b) => 1 - b));
  const gsBySeason = [0, 1, 2, 3].map((y) => smooth(acc.map((a) => (a.n ? a.gs[y]! / a.n : 0))));
  return acc.map((a, i) => ({
    slot: i + 1,
    n: a.n,
    surplus: surplus[i]!,
    worth: worth[i]!,
    gameScore: gsBySeason.map((s) => s[i]!),
    starter: starter[i]!,
    rotation: rotation[i]!,
    bust: 1 - notBust[i]!,
    raw: a.n ? a.surplus / a.n : 0,
  }));
}

// ── Records in later seasons ────────────────────────────────────────────────────────────────

export interface TeamSeasonRecord {
  team: string;
  season: number;
  winPct: number;
}

export interface Persistence {
  lag: number;
  /** How much of a team's distance from .500 is still there `lag` seasons later. */
  rho: number;
  /** Spread of win% around that, `lag` seasons later. */
  sd: number;
  n: number;
}

/** For each lag, regress win% `lag` seasons later on this season's distance from .500. */
export function fitPersistence(rows: readonly TeamSeasonRecord[], maxLag: number): Persistence[] {
  const by = new Map(rows.map((r) => [`${r.team}-${r.season}`, r.winPct]));
  const out: Persistence[] = [];
  for (let lag = 1; lag <= maxLag; lag++) {
    let xy = 0;
    let xx = 0;
    const pairs: [number, number][] = [];
    for (const r of rows) {
      const later = by.get(`${r.team}-${r.season + lag}`);
      if (later === undefined) continue;
      const x = r.winPct - 0.5;
      const y = later - 0.5;
      pairs.push([x, y]);
      xy += x * y;
      xx += x * x;
    }
    const rho = xx > 0 ? xy / xx : 0;
    const ss = pairs.reduce((s, [x, y]) => s + (y - rho * x) ** 2, 0);
    out.push({ lag, rho, sd: Math.sqrt(ss / Math.max(1, pairs.length - 1)), n: pairs.length });
  }
  return out;
}

// ── Draft simulation ────────────────────────────────────────────────────────────────────────

export interface DraftTeam {
  code: string;
  conference: string;
}

export interface SeasonRun {
  /** Final wins this season, in `teams` order. */
  wins: readonly number[];
  /** Conference place, 0 = 1st. */
  place: readonly number[];
  /** Strength (points per game vs average) the team played at. */
  strength: readonly number[];
}

export interface DraftSimOptions {
  teams: readonly DraftTeam[];
  /** This season's simulated runs; the first draft in `years` follows this season. */
  season: readonly SeasonRun[];
  /** Persistence of win% by lag (1 = next season); past the last lag, the last is used. */
  persistence: readonly Persistence[];
  years: readonly number[];
  picks: readonly DraftPick[];
  /** Value of a pick at a slot (1-60). */
  value: (slot: number) => number;
  /** Chance the first team wins a play-in game at home, from the two strengths. */
  playIn: (home: number, away: number) => number;
  games?: number;
  seed: number;
}

export interface PickOutlook {
  year: number;
  round: number;
  original: string;
  /** Chance of each slot in its round (index 0 = first pick of the round). */
  slots: number[];
  expectedSlot: number;
  /** Who makes it, how often, and what it's worth to them on average. */
  holders: { team: string; p: number; value: number }[];
  /** Value whoever makes it. */
  value: number;
}

export interface DraftSim {
  runs: number;
  picks: PickOutlook[];
  /** Each team's own slot, by year and round: P(slot) by slot within the round. */
  slotOdds: Record<string, Record<number, [number[], number[]]>>;
}

/** A season's win% to a points-per-game strength (about 2.7 wins per point over 82 games). */
const strengthOf = (winPct: number, games: number) => ((winPct - 0.5) * games) / 2.7;

/** Who makes the playoffs from each conference: six seeds, then the play-in for 7 and 8. */
export function playoffTeams(
  teams: readonly DraftTeam[],
  wins: readonly number[],
  strength: readonly number[],
  tiebreak: readonly number[],
  playIn: (home: number, away: number) => number,
  rand: () => number,
): boolean[] {
  const made = teams.map(() => false);
  const confs = [...new Set(teams.map((t) => t.conference))];
  for (const c of confs) {
    const order = teams
      .flatMap((t, i) => (t.conference === c ? [i] : []))
      .sort((a, b) => wins[b]! - wins[a]! || tiebreak[a]! - tiebreak[b]!);
    order.slice(0, 6).forEach((i) => (made[i] = true));
    const [s7, s8, s9, s10] = order.slice(6, 10);
    if (s7 === undefined || s8 === undefined || s9 === undefined || s10 === undefined) continue;
    const game = (h: number, a: number) => (rand() < playIn(strength[h]!, strength[a]!) ? h : a);
    const w78 = game(s7, s8);
    const l78 = w78 === s7 ? s8 : s7;
    const w910 = game(s9, s10);
    made[w78] = true;
    made[game(l78, w910)] = true;
  }
  return made;
}

/**
 * Plays out every draft in `years` many times and settles every pick. This season's records
 * come from the season simulation. A season k years later has win%
 * .500 + rho(k) × (this season's win% − .500) + sd(k) × noise, with rho and sd fitted at each
 * lag: good teams stay good for a season or two, then land anywhere. Later seasons are drawn
 * independently given this one, so a team's 2029 and 2030 aren't tied to each other.
 */
export function simulateDrafts(o: DraftSimOptions): DraftSim {
  const rand = rng(o.seed);
  const normal = () => {
    const u = 1 - rand();
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const games = o.games ?? 82;
  const codes = o.teams.map((t) => t.code);
  type Acc = {
    slots: number[];
    sum: number;
    holders: Map<string, { n: number; value: number }>;
    value: number;
  };
  const acc = new Map<string, Acc>();
  const keyOf = (y: number, r: number, t: string) => `${y}-${r}-${t}`;
  for (const p of o.picks) {
    acc.set(keyOf(p.year, p.round, p.original), {
      slots: new Array<number>(30).fill(0),
      sum: 0,
      holders: new Map(),
      value: 0,
    });
  }
  const slotOdds: DraftSim["slotOdds"] = {};
  for (const c of codes) {
    slotOdds[c] = {};
    for (const y of o.years) slotOdds[c]![y] = [new Array(30).fill(0), new Array(30).fill(0)];
  }

  for (const run of o.season) {
    const orders: Record<number, DraftOrder> = {};
    const now = run.wins.map((w) => w / games);
    o.years.forEach((year, k) => {
      const tiebreak = codes.map(() => rand());
      let wins: number[];
      let strength: number[];
      if (k === 0) {
        wins = [...run.wins];
        strength = [...run.strength];
      } else {
        const per = o.persistence[Math.min(k, o.persistence.length) - 1]!;
        const winPct = now.map((x) =>
          Math.min(0.9, Math.max(0.1, 0.5 + per.rho * (x - 0.5) + per.sd * normal())),
        );
        wins = winPct.map((x) => Math.round(x * games));
        strength = winPct.map((x) => strengthOf(x, games));
      }
      const place = playoffTeams(o.teams, wins, strength, tiebreak, o.playIn, rand);
      const standings: Standing[] = codes.map((team, i) => ({
        team,
        wins: wins[i]!,
        playoff: place[i]!,
        tiebreak: tiebreak[i]!,
      }));
      const order = draftOrder(standings, rand);
      orders[year] = order;
      order.first.forEach((t, i) => slotOdds[t]![year]![0][i]!++);
      order.second.forEach((t, i) => slotOdds[t]![year]![1][i]!++);
    });
    for (const r of resolveDraft(o.picks as DraftPick[], orders)) {
      const a = acc.get(keyOf(r.year, r.round, r.original))!;
      const i = r.slot - (r.round === 1 ? 1 : 31);
      a.slots[i]!++;
      a.sum += r.slot;
      const v = o.value(r.slot);
      a.value += v;
      if (r.holder) {
        const h = a.holders.get(r.holder) ?? { n: 0, value: 0 };
        h.n++;
        h.value += v;
        a.holders.set(r.holder, h);
      }
    }
  }

  const runs = o.season.length;
  for (const c of codes)
    for (const y of o.years)
      for (const rr of slotOdds[c]![y]!) for (let i = 0; i < rr.length; i++) rr[i]! /= runs;
  const picks: PickOutlook[] = o.picks.map((p) => {
    const a = acc.get(keyOf(p.year, p.round, p.original))!;
    return {
      year: p.year,
      round: p.round,
      original: p.original,
      slots: a.slots.map((s) => s / runs),
      expectedSlot: a.sum / runs,
      value: a.value / runs,
      holders: [...a.holders]
        .map(([team, h]) => ({ team, p: h.n / runs, value: h.value / runs }))
        .sort((x, y) => y.p - x.p),
    };
  });
  return { runs, picks, slotOdds };
}

// ── Pricing terms a user makes up ───────────────────────────────────────────────────────────

/**
 * A team's own pick with protection, from its slot odds: the buyer gets it outside 1-`top`
 * (0 = unprotected) and the seller keeps it inside. Rollover to later years isn't priced.
 */
export function protectedValue(
  odds: readonly number[],
  value: (slot: number) => number,
  top: number,
  round = 1,
): { buyer: number; seller: number; conveys: number } {
  let buyer = 0;
  let seller = 0;
  let conveys = 0;
  odds.forEach((p, i) => {
    const slot = i + 1 + (round === 1 ? 0 : 30);
    if (i + 1 > top) {
      buyer += p * value(slot);
      conveys += p;
    } else seller += p * value(slot);
  });
  return { buyer, seller, conveys };
}

/**
 * The right to swap picks: the holder takes the other team's pick when it's better. Priced as
 * if the two teams' slots were independent (close for drafts a year or more away; a little
 * generous this season, when two teams can't land the same slot).
 */
export function swapValue(
  holderOdds: readonly number[],
  otherOdds: readonly number[],
  value: (slot: number) => number,
  round = 1,
): { gain: number; chance: number } {
  const base = round === 1 ? 1 : 31;
  let gain = 0;
  let chance = 0;
  holderOdds.forEach((pa, a) => {
    otherOdds.forEach((pb, b) => {
      if (b < a) {
        gain += pa * pb * (value(b + base) - value(a + base));
        chance += pa * pb;
      }
    });
  });
  return { gain, chance };
}
