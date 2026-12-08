import {
  CARE_METRICS,
  NETWORK,
  POPULATION,
  SPEND_PARTS,
  num,
  riskScore,
  type QualityExtra,
} from "./care";
import { pointsOf, type Figures } from "./sources";
import type { AcoYear } from "./types";

/** Every figure the Explore page can put on an axis. All CMS public, aggregate, one ACO-year each. */

export type ExploreFormat =
  | "rate"
  | "share"
  | "fraction"
  | "dollars"
  | "count"
  | "ratio"
  | "score"
  | "days"
  | "percent"
  | "per100"
  | "risk"
  | "points"
  | "perDollar";

export interface ExploreMetric {
  key: string;
  label: string;
  group: string;
  format: ExploreFormat;
  /** The CMS column, or what it's built from. */
  field: string;
  /** `f` is the ACO's benchmark pieces from data/aco/savings_sources.json, filled on the server. */
  of: (r: AcoYear, q: QualityExtra, f: Figures | null) => number | null;
}

const perPerson = (name: string) => (r: AcoYear) => {
  const v = num(r[name]);
  return v === null || !r.person_years ? null : v / r.person_years;
};

const MONEY: ExploreMetric[] = [
  {
    key: "savings_rate",
    label: "Savings rate",
    group: "Money",
    format: "fraction",
    field: "Sav_rate",
    of: (r) => num(r.savings_rate),
  },
  {
    key: "saved_per_person",
    label: "Saved against target, per person",
    group: "Money",
    format: "dollars",
    field: "BnchmkMinExp ÷ N_AB_Year_PY",
    of: perPerson("benchmark_minus_expenditure"),
  },
  {
    key: "paid_per_person",
    label: "Paid to the ACO, per person",
    group: "Money",
    format: "dollars",
    field: "EarnSaveLoss ÷ N_AB_Year_PY",
    of: perPerson("earned_savings_loss"),
  },
  {
    key: "spend_per_person",
    label: "Spending per person",
    group: "Money",
    format: "dollars",
    field: "ABtotExp ÷ N_AB_Year_PY",
    of: perPerson("expenditure_total"),
  },
  {
    key: "target_per_person",
    label: "Spending target per person",
    group: "Money",
    format: "dollars",
    field: "ABtotBnchmk ÷ N_AB_Year_PY",
    of: perPerson("benchmark_total"),
  },
  {
    key: "quality_score",
    label: "Quality score",
    group: "Money",
    format: "score",
    field: "QualScore",
    of: (r) => num(r.quality_score),
  },
];

const CARE: ExploreMetric[] = CARE_METRICS.map((m) => ({
  key: m.key,
  label: m.unit === "per 1,000" ? `${m.label}, per 1,000` : m.label,
  group: "Care use",
  format: m.format,
  field: m.field,
  of: m.of,
}));

const SPEND: ExploreMetric[] = SPEND_PARTS.map((p) => ({
  key: p.key,
  label: `${p.label}, spending per person`,
  group: "Spending by setting",
  format: "dollars",
  field: p.field,
  of: (r) => num(r[p.key]),
}));

const PATIENTS: ExploreMetric[] = [
  {
    key: "person_years",
    label: "Size (person-years)",
    group: "Patients",
    format: "count",
    field: "N_AB_Year_PY",
    of: (r) => num(r.person_years),
  },
  {
    key: "risk_score",
    label: "Risk score (CMS-HCC)",
    group: "Patients",
    format: "risk",
    field: "CMS_HCC_RiskScore_*_PY",
    of: (r) => riskScore(r, "hcc_py"),
  },
  ...POPULATION.map((p) => ({
    key: `share_${p.key}`,
    label: `Share: ${p.label.toLowerCase()}`,
    group: "Patients",
    format: "share" as const,
    field: p.field,
    of: (r: AcoYear) => p.of(r),
  })),
];

const NETWORK_METRICS: ExploreMetric[] = NETWORK.map((n) => ({
  key: `network_${n.key}`,
  label: n.label,
  group: "Network",
  format: n.format === "count" ? "count" : "ratio",
  field: n.field,
  of: (r: AcoYear) => n.of(r),
}));

/** Its savings, split into CMS's benchmark pieces, and money and spending for its patients' risk.
 * Method: docs/methods/aco-savings-sources.md. */
const BENCHMARK: ExploreMetric[] = [
  {
    key: "past_points",
    label: "Savings against its own past, points",
    group: "Benchmark & risk",
    format: "points",
    field: "Own trended past + risk change − ABtotExp, ÷ ABtotBnchmk",
    of: (_r, _q, f) => {
      if (!f) return null;
      if (!f.split) return pointsOf(f, "rest");
      return f.own === null || f.risk === null ? null : (f.own + f.risk) / f.benchmark;
    },
  },
  {
    key: "adjustment_points",
    label: "Adjustment, points",
    group: "Benchmark & risk",
    format: "points",
    field: "RegAdj or PriorSavAdj (FinalAdjCat), trended, ÷ ABtotBnchmk",
    of: (_r, _q, f) => (f ? pointsOf(f, "adjustment") : null),
  },
  {
    key: "risk_points",
    label: "Risk score change, points",
    group: "Benchmark & risk",
    format: "points",
    field: "Capped CMS_HCC_RiskScore_* ratio, PY ÷ BY3, in the target, ÷ ABtotBnchmk",
    of: (_r, _q, f) => (f?.split ? pointsOf(f, "risk") : null),
  },
  {
    key: "target_per_expected",
    label: "Target per expected dollar",
    group: "Benchmark & risk",
    format: "perDollar",
    field: "ABtotBnchmk ÷ expected cost for CMS_HCC_RiskScore_*_PY",
    of: (_r, _q, f) => f?.targetPerExpected ?? null,
  },
  {
    key: "spend_per_expected",
    label: "Spending per expected dollar",
    group: "Benchmark & risk",
    format: "perDollar",
    field: "ABtotExp ÷ expected cost for CMS_HCC_RiskScore_*_PY",
    of: (_r, _q, f) => f?.spendPerExpected ?? null,
  },
  {
    key: "hcc_growth",
    label: "Risk score growth since base years",
    group: "Benchmark & risk",
    format: "fraction",
    field: "CMS_HCC_RiskScore_*_PY ÷ CMS_HCC_RiskScore_*_BY3 − 1",
    of: (_r, _q, f) => f?.hccGrowth ?? null,
  },
  {
    key: "beyond_demog",
    label: "Risk score growth beyond age and enrollment",
    group: "Benchmark & risk",
    format: "fraction",
    field: "HCC growth − Demog_RiskScore_* growth",
    of: (_r, _q, f) => f?.beyondDemog ?? null,
  },
];

export const EXPLORE_METRICS: ExploreMetric[] = [
  ...MONEY,
  ...BENCHMARK,
  ...CARE,
  ...SPEND,
  ...PATIENTS,
  ...NETWORK_METRICS,
];

export const exploreMetric = (key: string | undefined) =>
  EXPLORE_METRICS.find((m) => m.key === key);

export function showExplore(format: ExploreFormat, v: number): string {
  const s =
    format === "fraction"
      ? `${(v * 100).toFixed(1)}%`
      : format === "share"
        ? `${Math.round(v * 100)}%`
        : format === "percent"
          ? `${v.toFixed(1)}%`
          : format === "dollars"
            ? `$${Math.round(v).toLocaleString("en-US")}`
            : format === "score" || format === "days" || format === "per100"
              ? v.toFixed(1)
              : format === "ratio"
                ? v.toFixed(v < 10 ? 2 : 0)
                : format === "risk"
                  ? v.toFixed(2)
                  : format === "points"
                    ? (v * 100).toFixed(1)
                    : format === "perDollar"
                      ? `$${v.toFixed(2)}`
                      : Math.round(v).toLocaleString("en-US");
  return s.replace("-", "−");
}

/** Average ranks, ties sharing the mean of the ranks they span. */
export function ranks(v: number[]): number[] {
  const order = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(v.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[order[k]![1]] = rank;
    i = j + 1;
  }
  return out;
}

function pearson(x: number[], y: number[]): number | null {
  const n = x.length;
  if (n < 3) return null;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i]! - mx) * (y[i]! - my);
    sxx += (x[i]! - mx) ** 2;
    syy += (y[i]! - my) ** 2;
  }
  return sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy);
}

/** Spearman's rank correlation: robust to the outliers ACO data is full of. */
export const spearman = (x: number[], y: number[]) => pearson(ranks(x), ranks(y));

/** Plain words for a rank correlation's size. */
export function strength(rho: number): string {
  const a = Math.abs(rho);
  const size = a < 0.1 ? "No" : a < 0.3 ? "A weak" : a < 0.5 ? "A moderate" : "A strong";
  if (size === "No") return "No clear link";
  return `${size} ${rho > 0 ? "positive" : "negative"} link`;
}

/** Linear-interpolated quantile of sorted values. */
export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const at = (sorted.length - 1) * p;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

/** Round tick values covering [lo, hi], about `count` of them. */
export function ticks(lo: number, hi: number, count = 5): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) {
    out.push(Number(v.toPrecision(12)));
  }
  return out;
}
