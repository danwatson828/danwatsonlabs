import "server-only";
import sourcesFile from "../../../data/aco/savings_sources.json";
import { careStat, type CareStat } from "./care";
import { basesOf, type BasisKey, type CareBasis } from "./care-data";
import { acosIn, findAco, models } from "./data";
import { median } from "./peers";
import {
  adjustmentKind,
  figuresAt,
  pieceLabel,
  piecesOf,
  pointsOf,
  rateOf,
  sourcesHeadline,
  type AdjustmentKind,
  type Figures,
  type PieceKey,
  type SourcesTable,
} from "./sources";
import { YEARS, type AcoYear, type Year } from "./types";

const TABLES = sourcesFile.years as unknown as Record<string, SourcesTable>;
const INDEX = new Map(
  Object.entries(TABLES).map(([y, t]) => [y, new Map(t.aco_id.map((id, i) => [id, i]))]),
);

export const SOURCE_YEARS = YEARS.filter((y) => String(y) in TABLES);

export function figuresOf(id: string, year: Year): Figures | null {
  const t = TABLES[String(year)];
  const i = INDEX.get(String(year))?.get(id);
  return t && i !== undefined ? figuresAt(t, i) : null;
}

/** Own past with risk growth inside it, for every ACO, so a two-piece ACO has peers to meet. */
const pastOf = (f: Figures): number | null => {
  if (f.split && f.own !== null && f.risk !== null) return (f.own + f.risk) / f.benchmark;
  return pointsOf(f, "rest");
};

export type StatKey =
  | "rate"
  | "adjustment"
  | "risk"
  | "own"
  | "rest"
  | "targetPerExpected"
  | "spendPerExpected"
  | "hccPy"
  | "hccGrowth"
  | "beyondDemog"
  | "benchmark"
  | "spending";

/** Every percentile here is the share of the group below the ACO. */
const STATS: Record<StatKey, (f: Figures) => number | null> = {
  rate: rateOf,
  adjustment: (f) => pointsOf(f, "adjustment"),
  risk: (f) => (f.split ? pointsOf(f, "risk") : null),
  own: (f) => (f.split ? pointsOf(f, "own") : null),
  rest: pastOf,
  targetPerExpected: (f) => f.targetPerExpected,
  spendPerExpected: (f) => f.spendPerExpected,
  hccPy: (f) => f.hccPy,
  hccGrowth: (f) => f.hccGrowth,
  beyondDemog: (f) => f.beyondDemog,
  benchmark: (f) => f.benchmark,
  spending: (f) => f.spending,
};

export const STAT_KEYS = Object.keys(STATS) as StatKey[];

export type SourcesBasis = CareBasis & { group: string };

function groupNoun(key: BasisKey, aco: AcoYear): string {
  if (key === "all") return "ACOs";
  if (key === "similar") return "ACOs with similar patients";
  if (key === "contract") return "ACOs on a similar contract";
  const states = aco.service_area_states ?? [];
  return states.length === 1 ? `ACOs that also serve ${states[0]}` : "ACOs in the same states";
}

const TYPE_LABELS = {
  esrd: "Kidney failure (ESRD)",
  dis: "Disabled, under 65",
  agdu: "65+, also on Medicaid",
  agnd: "65+, Medicare only",
} as const;

export interface RiskType {
  key: keyof typeof TYPE_LABELS;
  label: string;
  /** Share of its person-years this year. */
  share: number;
  by3: number | null;
  py: number | null;
}

export interface SourcesHistory {
  year: Year;
  rate: number;
  points: Partial<Record<PieceKey, number>>;
  split: boolean;
  kind: AdjustmentKind | null;
  targetPerExpected: number | null;
  hccPy: number | null;
  /** Share of that year's ACOs below its savings rate. */
  ratePercentile: number | null;
}

interface Share {
  share: number | null;
  low: number | null;
  high: number | null;
}
interface Q2Piece {
  top: number | null;
  rest: number | null;
  low: number | null;
  high: number | null;
  differs: boolean;
}
export interface ProgramYear {
  acos: number;
  split: number;
  not_split: { reconcile: number; risk: number; group: number };
  pieces: { n: number; shares: Record<string, Share>; main: string | null };
  top_quarter: { cut: number; n_top: number; n_rest: number; pieces: Record<string, Q2Piece> };
  money_or_spending: Record<
    "all" | "within_state",
    { n: number; shares: Record<"money" | "thrift", Share>; main: string | null }
  >;
  use: Record<string, { rho: number | null; low: number | null; high: number | null; n: number }>;
}

const PROGRAM = (models as unknown as { savings_sources: { years: Record<string, ProgramYear> } })
  .savings_sources.years;

export const programSources = (year: Year): ProgramYear | null => PROGRAM[String(year)] ?? null;

export interface SourcesContext {
  year: Year;
  personYears: number;
  bases: SourcesBasis[];
  me: Figures;
  kind: AdjustmentKind | null;
  stats: Record<StatKey, Partial<Record<BasisKey, CareStat>>>;
  headlines: Partial<Record<BasisKey, string>>;
  types: RiskType[];
  history: SourcesHistory[];
  program: ProgramYear | null;
}

function ratePercentile(id: string, year: Year): number | null {
  const me = figuresOf(id, year);
  if (!me) return null;
  const others = acosIn(year)
    .filter((r) => r.aco_id !== id && !r.mid_year_termination)
    .flatMap((r) => {
      const f = figuresOf(r.aco_id, year);
      return f ? [rateOf(f)] : [];
    });
  return careStat(rateOf(me), others, "higher").percentile;
}

/** Everything the Benchmark and risk tab shows for one ACO and year. */
export function sourcesContext(id: string, year: Year): SourcesContext | null {
  const aco = findAco(id, year);
  const me = figuresOf(id, year);
  if (!aco || !me) return null;
  const groups = basesOf(aco, year).map((g) => ({
    basis: { ...g.basis, group: groupNoun(g.basis.key, aco) },
    figures: g.rows.flatMap((r) => figuresOf(r.aco_id, year) ?? []),
  }));
  const stats = Object.fromEntries(
    STAT_KEYS.map((k) => [
      k,
      Object.fromEntries(
        groups.map((g) => [
          g.basis.key,
          careStat(STATS[k](me), g.figures.map(STATS[k]), k === "rate" ? "higher" : null),
        ]),
      ),
    ]),
  ) as SourcesContext["stats"];
  const kind = adjustmentKind(aco.adjustment_category, year);

  const headlines: SourcesContext["headlines"] = {};
  for (const g of groups) {
    const k = g.basis.key;
    headlines[k] = sourcesHeadline({
      rate: rateOf(me),
      ratePercentile: stats.rate[k]?.percentile ?? null,
      group: g.basis.group,
      pieces: piecesOf(me).map((p) => ({
        key: p,
        label: pieceLabel(p, kind),
        value: pointsOf(me, p)!,
        typical: stats[p][k]?.median ?? null,
      })),
      targetPercentile: stats.targetPerExpected[k]?.percentile ?? null,
      spendPercentile: stats.spendPerExpected[k]?.percentile ?? null,
    });
  }

  const total = (["esrd", "dis", "agdu", "agnd"] as const).reduce(
    (t, k) => t + (Number(aco[`person_years_${k}`]) || 0),
    0,
  );
  const types: RiskType[] = (["esrd", "dis", "agdu", "agnd"] as const).flatMap((k) => {
    const py = Number(aco[`person_years_${k}`]) || 0;
    if (!py || !total) return [];
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    return [
      {
        key: k,
        label: TYPE_LABELS[k],
        share: py / total,
        by3: num(aco[`hcc_${k}_by3`]),
        py: num(aco[`hcc_${k}_py`]),
      },
    ];
  });

  const history: SourcesHistory[] = SOURCE_YEARS.flatMap((y) => {
    const f = figuresOf(id, y);
    if (!f || y > year) return [];
    const row = findAco(id, y);
    return [
      {
        year: y,
        rate: rateOf(f),
        points: Object.fromEntries(piecesOf(f).map((p) => [p, pointsOf(f, p)!])),
        split: f.split,
        kind: adjustmentKind(row?.adjustment_category, y),
        targetPerExpected: f.targetPerExpected,
        hccPy: f.hccPy,
        ratePercentile: ratePercentile(id, y),
      },
    ];
  });

  return {
    year,
    personYears: aco.person_years,
    bases: groups.map((g) => g.basis),
    me,
    kind,
    stats,
    headlines,
    types,
    history,
    program: programSources(year),
  };
}

/** One row per ACO for a year, for Insights' list of top savers and for Compare. */
export interface SourcesRow {
  id: string;
  name: string;
  states: string[];
  rate: number;
  points: Partial<Record<PieceKey, number>>;
  split: boolean;
  kind: AdjustmentKind | null;
  targetPerExpected: number | null;
  spendPerExpected: number | null;
  hccPy: number | null;
  hccGrowth: number | null;
  /** Per 1,000 person-years, as CMS published them. */
  admissions: number;
  edVisits: number;
  /** Share of the year's ACOs below it, 0-100. */
  percentiles: Partial<Record<StatKey | "admissions" | "edVisits", number>>;
}

const ROWS = new Map<Year, SourcesRow[]>();

/** Built once per year: every ACO ranks against every other on seven columns. */
export function sourcesRows(year: Year): SourcesRow[] {
  if (!ROWS.has(year)) ROWS.set(year, buildRows(year));
  return ROWS.get(year)!;
}

function buildRows(year: Year): SourcesRow[] {
  const acos = acosIn(year).filter((r) => !r.mid_year_termination);
  const withFigures = acos.flatMap((r) => {
    const f = figuresOf(r.aco_id, year);
    return f ? [{ r, f }] : [];
  });
  const rank = (values: (number | null)[], v: number | null) => {
    const others = values.filter((x): x is number => x !== null);
    return v === null ? undefined : (careStat(v, others, null).percentile ?? undefined);
  };
  const cols = {
    rate: withFigures.map(({ f }) => rateOf(f)),
    targetPerExpected: withFigures.map(({ f }) => f.targetPerExpected),
    spendPerExpected: withFigures.map(({ f }) => f.spendPerExpected),
    hccPy: withFigures.map(({ f }) => f.hccPy),
    hccGrowth: withFigures.map(({ f }) => f.hccGrowth),
    admissions: withFigures.map(({ r }) => r.admissions),
    edVisits: withFigures.map(({ r }) => r.ed_visits),
  };
  return withFigures.map(({ r, f }, i) => ({
    id: r.aco_id,
    name: r.aco_name,
    states: r.service_area_states ?? [],
    rate: rateOf(f),
    points: Object.fromEntries(piecesOf(f).map((p) => [p, pointsOf(f, p)!])),
    split: f.split,
    kind: adjustmentKind(r.adjustment_category, year),
    targetPerExpected: f.targetPerExpected,
    spendPerExpected: f.spendPerExpected,
    hccPy: f.hccPy,
    hccGrowth: f.hccGrowth,
    admissions: r.admissions,
    edVisits: r.ed_visits,
    percentiles: Object.fromEntries(
      (Object.keys(cols) as (keyof typeof cols)[]).flatMap((k) => {
        const v = cols[k][i] ?? null;
        const p = rank(
          cols[k].filter((_, j) => j !== i),
          v,
        );
        return p === undefined ? [] : [[k, p]];
      }),
    ),
  }));
}

/** The program's median of each piece among ACOs with all three, for one year. */
export function typicalPieces(year: Year): Partial<Record<PieceKey, number>> {
  const t = TABLES[String(year)];
  if (!t) return {};
  const all = t.aco_id.flatMap((_, i) => figuresAt(t, i) ?? []).filter((f) => f.split);
  const pick = (p: PieceKey) => median(all.flatMap((f) => pointsOf(f, p) ?? []));
  return Object.fromEntries(
    (["adjustment", "risk", "own"] as const).flatMap((p) => {
      const v = pick(p);
      return v === null ? [] : [[p, v]];
    }),
  );
}
