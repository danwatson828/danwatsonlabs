import {
  percentileRange,
  percentileRank,
  quantile,
  rankOf,
  rateAtPercentile,
  type Better,
} from "@dwl/mssp-rules";
import { sizeBand, trackFamily } from "./peers";
import type { AcoYear } from "./types";

export type MetricKey =
  | "savings_rate"
  | "earned"
  | "quality_score"
  | "spend_total"
  | "admissions"
  | "snf_discharges"
  | "snf_length_of_stay"
  | "ed_not_admitted"
  | "readmissions"
  | "primary_care_visits"
  | "spend_inpatient"
  | "spend_snf"
  | "spend_outpatient"
  | "spend_part_b";

export interface Metric {
  key: MetricKey;
  label: string;
  unit: string;
  format: "percent" | "dollars" | "count" | "score" | "days" | "rate";
  /** Null: neither direction is better, so a standing is shown but never judged. */
  better: Better | null;
  group: "Results" | "Use" | "Where the money goes";
  field: string;
}

export const METRICS: Metric[] = [
  {
    key: "savings_rate",
    label: "Savings rate",
    unit: "share of target",
    format: "percent",
    better: "higher",
    group: "Results",
    field: "Sav_rate",
  },
  {
    key: "earned",
    label: "Paid or owed",
    unit: "per person a year",
    format: "dollars",
    better: "higher",
    group: "Results",
    field: "EarnSaveLoss ÷ N_AB_Year_PY",
  },
  {
    key: "quality_score",
    label: "Quality score",
    unit: "of 100",
    format: "score",
    better: "higher",
    group: "Results",
    field: "QualScore",
  },
  {
    key: "spend_total",
    label: "Total spend",
    unit: "per person a year",
    format: "dollars",
    better: "lower",
    group: "Results",
    field: "ABtotExp ÷ N_AB_Year_PY",
  },
  {
    key: "admissions",
    label: "Admissions",
    unit: "per 1,000 people a year",
    format: "count",
    better: "lower",
    group: "Use",
    field: "ADM",
  },
  {
    key: "snf_discharges",
    label: "Nursing-facility stays",
    unit: "per 1,000 people a year",
    format: "rate",
    better: "lower",
    group: "Use",
    field: "P_SNF_ADM",
  },
  {
    key: "snf_length_of_stay",
    label: "Nursing-facility length of stay",
    unit: "days",
    format: "days",
    better: "lower",
    group: "Use",
    field: "SNF_LOS",
  },
  {
    key: "ed_not_admitted",
    label: "ER visits, not admitted",
    unit: "per 1,000 people a year",
    format: "count",
    better: "lower",
    group: "Use",
    field: "P_EDV_Vis − P_EDV_Vis_HOSP",
  },
  {
    key: "readmissions",
    label: "30-day readmissions",
    unit: "% of stays, adjusted by CMS",
    format: "score",
    better: "lower",
    group: "Use",
    field: "Measure_479",
  },
  {
    key: "primary_care_visits",
    label: "Primary care visits",
    unit: "per 1,000 people a year",
    format: "count",
    better: null,
    group: "Use",
    field: "P_EM_PCP_Vis",
  },
  {
    key: "spend_inpatient",
    label: "Inpatient spend",
    unit: "per person a year",
    format: "dollars",
    better: "lower",
    group: "Where the money goes",
    field: "CapAnn_INP_All",
  },
  {
    key: "spend_snf",
    label: "Nursing-facility spend",
    unit: "per person a year",
    format: "dollars",
    better: "lower",
    group: "Where the money goes",
    field: "CapAnn_SNF",
  },
  {
    key: "spend_outpatient",
    label: "Outpatient spend",
    unit: "per person a year",
    format: "dollars",
    better: null,
    group: "Where the money goes",
    field: "CapAnn_OPD",
  },
  {
    key: "spend_part_b",
    label: "Part B spend",
    unit: "per person a year",
    format: "dollars",
    better: null,
    group: "Where the money goes",
    field: "CapAnn_PB",
  },
];
export const metricOf = (key: MetricKey) => METRICS.find((m) => m.key === key)!;

/** One ACO, small enough to send the browser every ACO in the year. */
export interface Row {
  id: string;
  name: string;
  family: string;
  revenue: "low" | "high";
  size: string;
  states: string[];
  era: "2024 or later" | "before 2024";
  value: Record<MetricKey, number | null>;
  /** What a model that passed every test predicts for the people it serves. */
  expected: Partial<Record<MetricKey, number | null>>;
  /** Shares in the order of COMPOSITION. Null where CMS publishes too little. */
  composition: number[] | null;
}

/** What only the ACO being viewed needs. */
export interface Mine {
  /** The 30 ACOs whose people are most like its own. Null when none are close. */
  similar: string[] | null;
  /** Standard error of the log rate, as published and as modeled. */
  noise: Partial<Record<MetricKey, number | null>>;
  modeledNoise: Partial<Record<MetricKey, number | null>>;
}

/** Order and names match case_mix.json. */
export const COMPOSITION: { key: string; label: string }[] = [
  { key: "share_under_65", label: "Under 65" },
  { key: "share_75_84", label: "Age 75 to 84" },
  { key: "share_85_plus", label: "Age 85 or older" },
  { key: "share_female", label: "Female" },
  { key: "share_dual", label: "On Medicare and Medicaid" },
  { key: "share_dis", label: "Disabled" },
  { key: "share_esrd", label: "Kidney failure" },
  { key: "share_lti", label: "Living in a nursing home" },
];

export function toRow(
  r: AcoYear,
  readmissions: number | null,
  expected: Partial<Record<MetricKey, number | null>>,
  composition: number[] | null,
): Row {
  const per = (n: number) => n / r.person_years;
  return {
    id: r.aco_id,
    name: r.aco_name,
    family: trackFamily(r.track),
    revenue: r.revenue_category,
    size: sizeBand(r.assigned_beneficiaries),
    states: r.service_area_states ?? [],
    era: r.current_start_date >= "2024-01-01" ? "2024 or later" : "before 2024",
    value: {
      savings_rate: r.savings_rate,
      earned: per(r.earned_savings_loss),
      quality_score: r.quality_score,
      spend_total: per(r.expenditure_total),
      admissions: r.admissions,
      snf_discharges: r.snf_discharges,
      snf_length_of_stay: r.snf_length_of_stay,
      ed_not_admitted: r.ed_visits - r.ed_visits_admitted,
      readmissions,
      primary_care_visits: r.primary_care_visits,
      spend_inpatient: r.spend_inpatient,
      spend_snf: r.spend_snf,
      spend_outpatient: r.spend_outpatient,
      spend_part_b: r.spend_part_b,
    },
    expected,
    composition,
  };
}

export type Criterion = "family" | "revenue" | "size" | "state" | "era";
export const CRITERIA: { key: Criterion; label: string; of: (r: Row) => string }[] = [
  { key: "family", label: "Track", of: (r) => r.family },
  { key: "revenue", label: "Revenue", of: (r) => `${r.revenue} revenue` },
  { key: "size", label: "Size", of: (r) => `${r.size} beneficiaries` },
  { key: "state", label: "State", of: (r) => `serves ${r.states.join(" or ")}` },
  { key: "era", label: "Target rules", of: (r) => `agreement began ${r.era}` },
];
/** Plan definition 11. */
export const DEFAULT_CRITERIA: Criterion[] = ["family", "revenue", "size"];
/** Fewer than this and a percentile means little, so none is shown. */
export const MIN_PEERS = 10;

/** Everyone else who matches on every chosen criterion. None chosen means the whole country. */
export function choosePeers(me: Row, all: Row[], criteria: Criterion[]): Row[] {
  return all.filter(
    (r) =>
      r.id !== me.id &&
      criteria.every((c) =>
        c === "state"
          ? r.states.some((s) => me.states.includes(s))
          : c === "family"
            ? r.family === me.family
            : r[c] === me[c],
      ),
  );
}

/** How this ACO is compared. Nothing is adjusted unless a model earned it. */
export type Basis = "contract" | "patients" | "modeled";

export function peersOn(
  basis: Basis,
  me: Row,
  all: Row[],
  criteria: Criterion[],
  mine: Mine,
): Row[] {
  if (basis !== "patients") return choosePeers(me, all, criteria);
  const near = new Set(mine.similar ?? []);
  return all.filter((r) => near.has(r.id));
}

export interface Standing {
  metric: Metric;
  value: number;
  expected: number | null;
  adjusted: boolean;
  /** Peers in this ACO's own terms: adjusted, each peer's rate if it had this ACO's case mix. */
  peers: { id: string; name: string; value: number }[];
  /** 100 is best. Where neither direction is better, the share of peers with a lower value. */
  percentile: number;
  /** 80% range of the percentile from this ACO's own sampling and model error. */
  range: { low: number; high: number } | null;
  rank: number;
  of: number;
  p10: number;
  p25: number;
  median: number;
  p75: number;
  p90: number;
  mean: number;
  sd: number;
}

/** Null when this ACO has no value or too few peers do. */
export function standing(
  me: Row,
  peers: Row[],
  metric: Metric,
  adjust = false,
  mine?: Mine,
): Standing | null {
  const value = me.value[metric.key];
  if (value === null || !Number.isFinite(value)) return null;
  const expected = me.expected[metric.key] ?? null;
  const adjusted = adjust && expected !== null;
  const list = peers.flatMap((p) => {
    const raw = p.value[metric.key];
    const theirs = p.expected[metric.key] ?? null;
    if (raw === null || !Number.isFinite(raw) || (adjusted && theirs === null)) return [];
    return [{ id: p.id, name: p.name, value: adjusted ? (raw / theirs!) * expected : raw }];
  });
  if (list.length < MIN_PEERS) return null;
  const v = list.map((p) => p.value);
  const better = metric.better ?? "higher";
  const error = (adjusted ? mine?.modeledNoise : mine?.noise)?.[metric.key] ?? null;
  const mean = v.reduce((t, x) => t + x, 0) / v.length;
  return {
    metric,
    value,
    expected,
    adjusted,
    peers: list,
    percentile: percentileRank(value, v, better),
    range: error === null ? null : percentileRange(value, v, better, error),
    ...rankOf(value, v, better),
    p10: quantile(v, 0.1),
    p25: quantile(v, 0.25),
    median: quantile(v, 0.5),
    p75: quantile(v, 0.75),
    p90: quantile(v, 0.9),
    mean,
    sd: Math.sqrt(v.reduce((t, x) => t + (x - mean) ** 2, 0) / (v.length - 1)),
  };
}

export interface Comparison {
  basis: Basis;
  standing: Standing | null;
}

/** The same measure on every basis that exists for it. */
export function compareAll(
  me: Row,
  all: Row[],
  criteria: Criterion[],
  mine: Mine,
  metric: Metric,
): Comparison[] {
  return (["contract", "patients", "modeled"] as const).map((basis) => {
    const peers = peersOn(basis, me, all, criteria, mine);
    const s = standing(me, peers, metric, basis === "modeled", mine);
    return { basis, standing: basis === "modeled" && !s?.adjusted ? null : s };
  });
}

/** Further apart than this and the answer depends on who it's compared with. */
export const DISAGREE = 25;
export function spread(comparisons: Comparison[]): { low: number; high: number } | null {
  const p = comparisons.flatMap((c) => c.standing?.percentile ?? []);
  return p.length < 2 ? null : { low: Math.min(...p), high: Math.max(...p) };
}

export const atPercentile = (s: Standing, percentile: number) =>
  rateAtPercentile(
    s.peers.map((p) => p.value),
    percentile,
    s.metric.better ?? "higher",
  );

/**
 * The rate a preset asks for. Percentiles interpolate between peers, so the one just above an ACO
 * can land on a rate worse than its own; a preset then asks for no change.
 */
export function presetRate(s: Standing, percentile: number): number {
  if (percentile <= s.percentile) return s.value;
  const rate = atPercentile(s, percentile);
  return s.metric.better === "higher" ? Math.max(s.value, rate) : Math.min(s.value, rate);
}

export type Band = "top" | "upper" | "lower" | "bottom";
export const bandOf = (percentile: number): Band =>
  percentile >= 75 ? "top" : percentile >= 50 ? "upper" : percentile >= 25 ? "lower" : "bottom";
export const BAND_TEXT: Record<Band, string> = {
  top: "Top quarter",
  upper: "Above median",
  lower: "Below median",
  bottom: "Bottom quarter",
};

export function ordinal(n: number): string {
  const k = Math.min(99, Math.max(1, Math.floor(n + 1e-9)));
  const tail = k % 100;
  const suffix =
    tail > 10 && tail < 14
      ? "th"
      : k % 10 === 1
        ? "st"
        : k % 10 === 2
          ? "nd"
          : k % 10 === 3
            ? "rd"
            : "th";
  return `${k}${suffix}`;
}

export function show(metric: Metric, n: number): string {
  const s =
    metric.format === "percent"
      ? `${(n * 100).toFixed(1)}%`
      : metric.format === "dollars"
        ? `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`
        : metric.format === "count"
          ? Math.round(n).toLocaleString("en-US")
          : n.toFixed(1);
  return s.replace("-", "−");
}
