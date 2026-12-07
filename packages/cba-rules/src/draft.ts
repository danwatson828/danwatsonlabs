/**
 * Draft picks: the lottery, the draft order, who ends up with each pick once the order is known,
 * and the Stepien rule. docs/cba/draft-picks.md.
 *
 * The lottery and the order are NBA rules, not the CBA: the 2019 lottery reform (NBA.com, "Draft
 * lottery odds"). The Stepien rule and the seven-drafts-out limit are in the NBA By-Laws (Art.
 * VII), whose text wasn't read; the rule here follows its published summaries (RealGM's CBA
 * Encyclopedia, Hoops Rumors' glossary). Frozen picks are CBA Art. VII §2(f).
 */

/** Combinations out of 1,000 for the 14 lottery teams, worst record first. */
export const LOTTERY_COMBINATIONS = [140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5];
/** Picks decided by the drawing; the rest of the lottery goes in record order. */
export const LOTTERY_DRAWS = 4;
export const LOTTERY_TEAMS = LOTTERY_COMBINATIONS.length;

/**
 * Exact lottery odds: [seed][pick], seed 0 the worst record. Enumerates every ordered draw of
 * four teams, each drawn in proportion to its combinations among those left.
 */
export function lotteryOdds(): number[][] {
  const n = LOTTERY_TEAMS;
  const odds = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const total = LOTTERY_COMBINATIONS.reduce((a, b) => a + b, 0);
  const walk = (drawn: number[], p: number, left: number) => {
    if (drawn.length === LOTTERY_DRAWS) {
      drawn.forEach((t, i) => (odds[t]![i]! += p));
      let next = LOTTERY_DRAWS;
      for (let t = 0; t < n; t++) if (!drawn.includes(t)) odds[t]![next++]! += p;
      return;
    }
    for (let t = 0; t < n; t++) {
      if (drawn.includes(t)) continue;
      const c = LOTTERY_COMBINATIONS[t]!;
      walk([...drawn, t], (p * c) / left, left - c);
    }
  };
  walk([], 1, total);
  return odds;
}

/** One lottery: `order` is the 14 lottery teams, worst record first. Returns picks 1-14. */
export function drawLottery(order: string[], rand: () => number): string[] {
  if (order.length !== LOTTERY_TEAMS) throw new Error(`The lottery needs ${LOTTERY_TEAMS} teams`);
  const left = order.map((team, i) => ({ team, c: LOTTERY_COMBINATIONS[i]! }));
  const top: string[] = [];
  while (top.length < LOTTERY_DRAWS) {
    const total = left.reduce((a, t) => a + t.c, 0);
    let r = rand() * total;
    const i = left.findIndex((t) => (r -= t.c) < 0);
    const k = i < 0 ? left.length - 1 : i;
    top.push(left[k]!.team);
    left.splice(k, 1);
  }
  return [...top, ...left.map((t) => t.team)];
}

export interface Standing {
  team: string;
  wins: number;
  /** Made the playoffs (including through the play-in). */
  playoff: boolean;
  /** Breaks ties in wins: lower picks earlier. Use a random number; the league flips coins. */
  tiebreak: number;
}

export interface DraftOrder {
  /** Round 1, pick 1 first. */
  first: string[];
  /** Round 2, pick 31 first. */
  second: string[];
}

const byRecord = (a: Standing, b: Standing) => a.wins - b.wins || a.tiebreak - b.tiebreak;

/**
 * Round 1: the 14 teams that missed the playoffs go through the lottery, then playoff teams
 * from the worst record up. Round 2: every team in record order, no lottery.
 */
export function draftOrder(standings: Standing[], rand: () => number): DraftOrder {
  const sorted = [...standings].sort(byRecord);
  const lottery = sorted.filter((s) => !s.playoff).map((s) => s.team);
  const playoff = sorted.filter((s) => s.playoff).map((s) => s.team);
  return {
    first: [...drawLottery(lottery, rand), ...playoff],
    second: sorted.map((s) => s.team),
  };
}

// ── Pick terms ──────────────────────────────────────────────────────────────────────────────

export interface PoolMember {
  team: string;
  /** In the pool only when the pick lands in this range; otherwise its team keeps it. */
  from?: number;
  to?: number;
}

export type PickTerms =
  | { type: "own" }
  | { type: "owed"; to: string }
  | { type: "frozen" }
  | { type: "forfeited" }
  /** By slot: each team gets the pick if it lands in its range; outside every range, the original keeps it. */
  | {
      type: "split";
      split: { team: string; from: number; to: number }[];
      /** A rolling protection: once it has conveyed in an earlier draft, it stays with its team. */
      unlessSettled?: boolean;
      /** The source's terms had an alternative about another obligation, left out here. */
      simplified?: boolean;
    }
  /** Goes to `to` only if an earlier pick did (or didn't) convey. */
  | {
      type: "conditional";
      to: string;
      if: { on: { year: number; original: string; to: string }; conveyed: boolean };
    }
  /** `holder` may swap its pick for `with`'s, when that pick is in from-to (if given). */
  | { type: "swap"; holder: string; with: string; from?: number; to?: number; mirrored?: boolean }
  /** The members' picks are ranked by slot and handed out by place (1 = best). */
  | {
      type: "pool";
      pool: string;
      members: PoolMember[];
      assign: { place: number; team: string }[];
      absorbed?: boolean;
    }
  /** Terms the parser doesn't model: best guess at the holder. */
  | { type: "complex"; holder: string; why: string };

export interface DraftPick {
  year: number;
  round: number;
  /** The team whose record sets the slot. */
  original: string;
  /** The source's terms, as written. */
  text: string;
  /** Every team that may end up with it. */
  holders: string[];
  terms: PickTerms;
}

export interface ResolvedPick {
  year: number;
  round: number;
  original: string;
  slot: number;
  /** Who makes the pick; null if it was forfeited. */
  holder: string | null;
}

const inRange = (slot: number, m: { from?: number; to?: number }) =>
  (m.from === undefined || slot >= m.from) && (m.to === undefined || slot <= m.to);

/**
 * Who makes each pick, given each draft's order. Drafts are settled in year order, so a
 * condition on an earlier pick ("if MIA does not convey its 2027 first") sees how it went.
 * Years without an order are skipped.
 */
export function resolveDraft(
  picks: DraftPick[],
  orders: Record<number, DraftOrder>,
): ResolvedPick[] {
  const out: ResolvedPick[] = [];
  const holderOf = new Map<string, string | null>();
  const conveyed = new Set<string>(); // `${original}-${round}-${to}` once a pick has gone to `to`
  const key = (year: number, round: number, original: string) => `${year}-${round}-${original}`;
  const years = [...new Set(picks.map((p) => p.year))].sort((a, b) => a - b);

  for (const year of years) {
    const order = orders[year];
    if (!order) continue;
    const slotOf = (round: number, team: string) => {
      const list = round === 1 ? order.first : order.second;
      const i = list.indexOf(team);
      if (i < 0) throw new Error(`${team} isn't in the ${year} order`);
      return i + 1 + (round === 1 ? 0 : 30);
    };
    for (const p of picks.filter((x) => x.year === year)) {
      const slot = slotOf(p.round, p.original);
      const t = p.terms;
      let holder: string | null = p.original;
      switch (t.type) {
        case "own":
        case "frozen":
          break;
        case "owed":
          holder = t.to;
          break;
        case "forfeited":
          holder = null;
          break;
        case "complex":
          holder = t.holder;
          break;
        case "split": {
          const settled =
            t.unlessSettled &&
            t.split.some(
              (s) => s.team !== p.original && conveyed.has(`${p.original}-${p.round}-${s.team}`),
            );
          if (!settled) holder = t.split.find((s) => inRange(slot, s))?.team ?? p.original;
          break;
        }
        case "conditional": {
          const on = holderOf.get(key(t.if.on.year, p.round, t.if.on.original));
          const went = on === t.if.on.to;
          holder = went === t.if.conveyed ? t.to : p.original;
          break;
        }
        case "swap": {
          const mine = slotOf(p.round, t.holder);
          const theirs = slotOf(p.round, t.with);
          const swaps = theirs < mine && inRange(theirs, t);
          if (p.original === t.holder) holder = swaps ? t.with : t.holder;
          else if (p.original === t.with) holder = swaps ? t.holder : t.with;
          break;
        }
        case "pool": {
          const present = t.members
            .map((m) => ({ m, slot: slotOf(p.round, m.team) }))
            .filter((x) => inRange(x.slot, x.m))
            .sort((a, b) => a.slot - b.slot);
          const place = present.findIndex((x) => x.m.team === p.original) + 1;
          if (place > 0) holder = t.assign.find((a) => a.place === place)?.team ?? null;
          break;
        }
      }
      holderOf.set(key(year, p.round, p.original), holder);
      if (holder && holder !== p.original) conveyed.add(`${p.original}-${p.round}-${holder}`);
      out.push({ year, round: p.round, original: p.original, slot, holder });
    }
  }
  return out;
}

// ── Trading picks ───────────────────────────────────────────────────────────────────────────

/** A pick a team will make, or may make. */
export interface Holding {
  year: number;
  round: number;
  original: string;
  /** Certain to be this team's whatever the draft order (a protected pick isn't). */
  sure: boolean;
}

export interface StepienVerdict {
  status: "legal" | "not_legal";
  /** Pairs of straight drafts the team would go without a sure first, new with this trade. */
  gaps: [number, number][];
  rules: string[];
  explanation: string;
}

/**
 * The Stepien rule: a trade can't leave a team without a first-round pick in two straight future
 * drafts. Any team's first counts, but only one it's sure to get: a pick that may not convey to
 * it (or may convey away) doesn't. A gap the team already had isn't charged to this trade.
 */
export function checkStepien(before: Holding[], after: Holding[], years: number[]): StepienVerdict {
  const rules = ["NBA By-Laws Art. VII (Stepien rule)"];
  const sureFirst = (hs: Holding[], y: number) =>
    hs.some((h) => h.year === y && h.round === 1 && h.sure);
  const gapsOf = (hs: Holding[]) => {
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < years.length; i++) {
      const [a, b] = [years[i]!, years[i + 1]!];
      if (!sureFirst(hs, a) && !sureFirst(hs, b)) out.push([a, b]);
    }
    return out;
  };
  const had = new Set(gapsOf(before).map((g) => g.join("-")));
  const gaps = gapsOf(after).filter((g) => !had.has(g.join("-")));
  if (gaps.length === 0) {
    return {
      status: "legal",
      gaps,
      rules,
      explanation: "Keeps a sure first-round pick in at least one of every two straight drafts.",
    };
  }
  return {
    status: "not_legal",
    gaps,
    rules,
    explanation: `Would leave no sure first-round pick in ${gaps
      .map(([a, b]) => `${a} and ${b}`)
      .join(
        ", or ",
      )}. Keep one of them, add protection that can't fail, or take another team's first.`,
  };
}

/** Why a pick can't be traded, if it can't. */
export function untradable(p: DraftPick, team: string): string | null {
  if (p.terms.type === "frozen" && p.original === team) {
    return "Frozen: the team was over the second apron, so this first can't be traded (CBA Art. VII §2(f)).";
  }
  if (p.terms.type === "forfeited") return "Forfeited by the league.";
  return null;
}
