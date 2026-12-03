import "server-only";
import models from "../../../data/aco/model_results.json";
import type { Proof } from "@/components/performance";
import { MARKET_LABELS, type MarketKey, type MarketResult } from "./market";
import { METRICS, type MetricKey } from "./performance";

export interface Interval {
  estimate: number;
  low: number;
  high: number;
}
export type ModelKey =
  "mean" | "composition" | "cost_score" | "composition_cost" | "flexible" | "similar_peers";
export interface Tested {
  r2: number;
  r2_low: number;
  r2_high: number;
  r2_2025: number;
  slope: number | null;
  by_fifth: number[] | null;
  by_group: Record<string, number[]>;
  typical_error: number;
  reliability: number;
  persistence: number;
  splits_passed?: number;
  rules?: Record<string, boolean>;
  added_rules?: Record<string, boolean>;
}
export interface Outcome {
  n: number;
  acos: number;
  models: Record<ModelKey, Tested>;
  cost_score: {
    gain: { reduction: number; low: number; high: number };
    test: Record<"between" | "within" | "within_stable" | "use_feeds_score", Interval>;
    earned: boolean;
  };
  outside: {
    measure: string;
    n: number;
    agreement: Record<ModelKey, Interval>;
    gain_over_published: Partial<Record<ModelKey, Interval>>;
  } | null;
  movement: {
    published_to_chosen: { median: number; over_20: number } | null;
    composition_to_cost: { median: number; over_20: number };
  };
  chosen_before_added_rules: ModelKey | null;
  chosen: ModelKey | null;
}
export interface CaseMix {
  outcomes: Record<string, Outcome>;
  balance: Record<string, { similar: number; all: number }>;
  rows: number;
  acos: number;
  left_out: number;
}

export const caseMix = models.case_mix as unknown as CaseMix;

const marketResults = models.market.measures as unknown as Record<MarketKey, MarketResult>;
export const marketProof = {
  rows: models.market.rows,
  acos: models.market.acos,
  ownShare: models.market.own_share.median,
  measures: (Object.keys(MARKET_LABELS) as MarketKey[]).map((key) => ({
    key,
    label: MARKET_LABELS[key],
    result: marketResults[key],
  })),
};

export const MODEL_NAMES: Record<ModelKey, string> = {
  mean: "No adjustment",
  composition: "Composition",
  cost_score: "Cost score alone",
  composition_cost: "Composition + cost score",
  flexible: "Flexible composition",
  similar_peers: "Similar peers",
};

const RULE_NAMES: Record<string, string> = {
  beats_mean: "explains too little",
  travels: "fails on PY2025",
  calibrated: "miscalibrated",
  fair_by_group: "off for some groups of ACOs",
  signal: "mostly noise",
  cost_score_earned: "cost score not earned",
  every_split: "unstable",
  holds_when_stable: "cost score tracks membership, not sickness",
  outside: "no closer to CMS's own adjusted rate",
};

/** Names of the rules a model failed, or none. */
export const failures = (m: Tested): string[] =>
  Object.entries({ ...m.rules, ...m.added_rules })
    .filter(([, ok]) => !ok)
    .map(([k]) => RULE_NAMES[k] ?? k);

/** The most accurate model that isn't in use, to say what stopped it. */
export function closest(o: Outcome): ModelKey {
  const tried = (Object.keys(o.models) as ModelKey[]).filter((k) => k !== "mean");
  return tried.reduce((a, b) => {
    const [x, y] = [failures(o.models[a]).length, failures(o.models[b]).length];
    return y < x || (y === x && o.models[b].r2 > o.models[a].r2) ? b : a;
  });
}

export const proofs: Partial<Record<MetricKey, Proof>> = Object.fromEntries(
  METRICS.flatMap((m) => {
    const o = caseMix.outcomes[m.key];
    if (!o) return [];
    const chosen = o.chosen;
    return [
      [
        m.key,
        {
          model: chosen && MODEL_NAMES[chosen].toLowerCase(),
          r2: chosen && o.models[chosen].r2,
        },
      ],
    ];
  }),
);
