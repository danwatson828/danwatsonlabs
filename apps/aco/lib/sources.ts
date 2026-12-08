/**
 * Where an ACO's savings come from, in CMS's own benchmark terms. The pipeline splits them
 * (pipelines/aco/savings_sources.py); this file only reads, labels and words them.
 * Method: docs/methods/aco-savings-sources.md.
 */

export type PieceKey = "adjustment" | "risk" | "own" | "rest";

/** One year's columns from data/aco/savings_sources.json, one entry per ACO. */
export interface SourcesTable {
  costs: Record<string, number>;
  aco_id: string[];
  benchmark: (number | null)[];
  spending: (number | null)[];
  historical: (number | null)[];
  adjustment_raw: (number | null)[];
  update: (number | null)[];
  ratio: (number | null)[];
  trend: (number | null)[];
  headroom: (number | null)[];
  adjustment: (number | null)[];
  risk: (number | null)[];
  own: (number | null)[];
  rest: (number | null)[];
  hcc_by3: (number | null)[];
  hcc_py: (number | null)[];
  hcc_growth: (number | null)[];
  demog_growth: (number | null)[];
  beyond_demog: (number | null)[];
  expected_cost: (number | null)[];
  target_per_expected: (number | null)[];
  spend_per_expected: (number | null)[];
  split: boolean[];
  capped: (boolean | null)[];
  rule: (string | null)[];
}

/** One ACO-year, per person-year in performance-year dollars unless noted. */
export interface Figures {
  benchmark: number;
  spending: number;
  /** Historical benchmark after its adjustment, base-year-3 dollars. */
  historical: number | null;
  /** The adjustment inside it, base-year-3 dollars. */
  adjustmentRaw: number | null;
  /** Benchmark ÷ historical: Medicare's trend times the risk ratio. */
  update: number | null;
  /** PY ÷ BY3 risk ratio after the cap. */
  ratio: number | null;
  trend: number | null;
  /** The rise in risk scores left before the cap stops it, as a fraction. */
  headroom: number | null;
  adjustment: number | null;
  risk: number | null;
  own: number | null;
  /** Own past and risk growth together, where the two can't be told apart. */
  rest: number | null;
  hccBy3: number | null;
  hccPy: number | null;
  hccGrowth: number | null;
  demogGrowth: number | null;
  beyondDemog: number | null;
  expectedCost: number | null;
  targetPerExpected: number | null;
  spendPerExpected: number | null;
  split: boolean;
  capped: boolean | null;
  rule: "pathways" | "demographic" | null;
}

export function figuresAt(t: SourcesTable, i: number): Figures | null {
  const b = t.benchmark[i];
  const s = t.spending[i];
  if (b == null || s == null || b <= 0) return null;
  return {
    benchmark: b,
    spending: s,
    historical: t.historical[i] ?? null,
    adjustmentRaw: t.adjustment_raw[i] ?? null,
    update: t.update[i] ?? null,
    ratio: t.ratio[i] ?? null,
    trend: t.trend[i] ?? null,
    headroom: t.headroom[i] ?? null,
    adjustment: t.adjustment[i] ?? null,
    risk: t.risk[i] ?? null,
    own: t.own[i] ?? null,
    rest: t.rest[i] ?? null,
    hccBy3: t.hcc_by3[i] ?? null,
    hccPy: t.hcc_py[i] ?? null,
    hccGrowth: t.hcc_growth[i] ?? null,
    demogGrowth: t.demog_growth[i] ?? null,
    beyondDemog: t.beyond_demog[i] ?? null,
    expectedCost: t.expected_cost[i] ?? null,
    targetPerExpected: t.target_per_expected[i] ?? null,
    spendPerExpected: t.spend_per_expected[i] ?? null,
    split: t.split[i] ?? false,
    capped: t.capped[i] ?? null,
    rule: (t.rule[i] as Figures["rule"]) ?? null,
  };
}

export const rateOf = (f: Figures) => (f.benchmark - f.spending) / f.benchmark;

/** Two decimals with a true minus, and no "−0.00". */
export function twoPlaces(v: number): string {
  const s = Math.abs(v).toFixed(2);
  return s === "0.00" || v >= 0 ? s : `−${s}`;
}

/** A share in points with its sign: "+2.3", "−0.4", or "0.0" where it rounds to nothing. */
export function signedPoints(v: number): string {
  const s = Math.abs(v * 100).toFixed(1);
  return s === "0.0" ? s : `${v > 0 ? "+" : "−"}${s}`;
}

/** A piece in savings-rate points: its dollars over the benchmark. */
export const pointsOf = (f: Figures, piece: PieceKey): number | null => {
  const v = f[piece];
  return v === null ? null : v / f.benchmark;
};

/** The pieces this ACO-year has: three where the checks passed, else two, else none. */
export function piecesOf(f: Figures): PieceKey[] {
  if (f.adjustment === null) return [];
  return f.split ? ["own", "adjustment", "risk"] : ["rest", "adjustment"];
}

export type AdjustmentKind = "regional" | "prior_savings" | "population" | "none";

/** Which adjustment CMS applied (FinalAdjCat). Before 2024 only the regional one existed. */
export function adjustmentKind(category: unknown, year: number): AdjustmentKind | null {
  if (year < 2024) return "regional";
  return category === "regional" ||
    category === "prior_savings" ||
    category === "population" ||
    category === "none"
    ? category
    : null;
}

const ADJUSTMENT: Record<AdjustmentKind, string> = {
  regional: "Regional adjustment",
  prior_savings: "Prior-savings adjustment",
  population: "Population adjustment",
  none: "Adjustment (none applied)",
};

export function pieceLabel(piece: PieceKey, kind: AdjustmentKind | null = null): string {
  if (piece === "adjustment") return kind ? ADJUSTMENT[kind] : "Adjustment";
  if (piece === "risk") return "Change in risk scores";
  if (piece === "own") return "Spending against its own past";
  return "Its own past and risk change";
}

export function pieceAbout(piece: PieceKey, kind: AdjustmentKind | null = null): string {
  if (piece === "adjustment") {
    if (kind === "prior_savings")
      return "Added to its target for savings in the three years before this agreement.";
    if (kind === "none") return "CMS applied no adjustment to its historical benchmark.";
    if (kind === "population") return "CMS's 2025 population adjustment.";
    return "Added (or taken) because its spending before the agreement was below (or above) its region's.";
  }
  if (piece === "risk")
    return "What the change in its patients' risk scores since its base years added to (or took from) its target, after CMS's cap.";
  if (piece === "own")
    return "What its own history would cost now, grown at Medicare's trend, less what it spent.";
  return "Its own trended history less what it spent, with risk growth inside it: the published risk scores don't rebuild CMS's risk ratio for this group.";
}

/** How the target was built, per person-year, in the order CMS builds it. */
export interface Ledger {
  /** Its own history before the adjustment, grown at Medicare's trend (and risk, if not split). */
  ownPast: number;
  risk: number | null;
  adjustment: number;
  target: number;
  spending: number;
  savings: number;
}

export function ledgerOf(f: Figures): Ledger | null {
  if (f.adjustment === null) return null;
  const ownPast = f.split && f.own !== null ? f.own + f.spending : f.rest! + f.spending;
  return {
    ownPast,
    risk: f.split ? f.risk : null,
    adjustment: f.adjustment,
    target: f.benchmark,
    spending: f.spending,
    savings: f.benchmark - f.spending,
  };
}

const pts = (x: number) => `${(Math.abs(x) * 100).toFixed(1)} points`;
const pct = (x: number) => `${(Math.abs(x) * 100).toFixed(1)}%`;

export interface HeadlineInput {
  rate: number;
  /** Share of the group below this ACO's savings rate, 0-100. */
  ratePercentile: number | null;
  /** "ACOs on a similar contract". */
  group: string;
  pieces: { key: PieceKey; label: string; value: number; typical: number | null }[];
  /** Share of the group below it, 0-100. */
  targetPercentile: number | null;
  spendPercentile: number | null;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "more than 87% of ACOs", or "the highest among ACOs" at the very top. Floors, so it never overstates. */
function above(p: number, group: string, word = "more"): string {
  if (p >= 100) return `the highest among ${group}`;
  return `${word} than ${Math.floor(p)}% of ${group}`;
}
function below(p: number, group: string): string {
  if (p <= 0) return `the lowest among ${group}`;
  return `lower than ${Math.floor(100 - p)}% of ${group}`;
}

/** Two or three sentences: how much it saved, which piece did it, and the money for its patients. */
export function sourcesHeadline(h: HeadlineInput): string {
  const out: string[] = [];
  const p = h.ratePercentile;
  if (h.rate >= 0)
    out.push(`It saved ${pct(h.rate)} of its target${p === null ? "" : `, ${above(p, h.group)}`}.`);
  else
    out.push(
      `It spent ${pct(h.rate)} more than its target${
        p === null
          ? ""
          : p <= 0
            ? `, the worst among ${h.group}`
            : `; ${Math.floor(p)}% of ${h.group} did worse`
      }.`,
    );

  const pieces = [...h.pieces].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const [top, ...others] = pieces;
  if (top) {
    const typical = top.typical === null ? "" : ` (typical: ${(top.typical * 100).toFixed(1)})`;
    const lead =
      top.value >= 0
        ? h.rate > 0 && top.value >= h.rate / 2
          ? "Most of it is"
          : "The largest part is"
        : "The biggest drag is";
    const sign = top.value < 0 ? "−" : "";
    let s = `${lead} ${lower(top.label)}: ${sign}${pts(top.value)}${typical}`;
    const rest = others
      .filter((o) => Math.abs(o.value) >= 0.01)
      .map((o) => `${lower(o.label)} ${o.value >= 0 ? "added" : "took"} ${pts(o.value)}`);
    if (rest.length) s += `; ${rest.join(", and ")}`;
    out.push(`${s}.`);
  }

  const t = h.targetPercentile;
  const sp = h.spendPercentile;
  const high = (x: number | null) => x !== null && x >= 80;
  const low = (x: number | null) => x !== null && x <= 20;
  if (high(t) || low(t)) {
    let s = `For how sick its patients are, its target is ${high(t) ? above(t!, h.group, "higher") : below(t!, h.group)}`;
    if (high(sp)) s += `, and its spending is ${above(sp!, "them", "higher")}`;
    else if (low(sp)) s += `, while its spending is ${below(sp!, "them")}`;
    out.push(`${s}.`);
  } else if (high(sp) || low(sp)) {
    out.push(
      `For how sick its patients are, its spending is ${high(sp) ? above(sp!, h.group, "higher") : below(sp!, h.group)}, on a target that's about typical.`,
    );
  }
  return out.join(" ");
}
