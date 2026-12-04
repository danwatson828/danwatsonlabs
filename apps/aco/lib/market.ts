export type MarketKey =
  "admissions" | "snf_discharges" | "snf_length_of_stay" | "ed_visits" | "spend_total";

export const MARKET_LABELS: Record<MarketKey, string> = {
  admissions: "Admissions",
  snf_discharges: "Nursing-facility stays",
  snf_length_of_stay: "Nursing-facility length of stay",
  ed_visits: "ER visits",
  spend_total: "Total spend",
};

/** The results-file columns behind each ACO rate. */
export const MARKET_FIELDS: Record<MarketKey, string> = {
  admissions: "ADM",
  snf_discharges: "P_SNF_ADM",
  snf_length_of_stay: "SNF_LOS",
  ed_visits: "P_EDV_Vis",
  spend_total: "ABtotExp",
};

/** Why an ACO has no figure. Decided by the pipeline, worded here. */
export const NO_FIGURE = {
  not_tested:
    "This comparison was only tested on full-year ACOs with at least 5,000 person-years, under 10% of them long-term institutionalized, and complete membership figures. This ACO wasn't one of them this year, so it gets none.",
  no_market_year:
    "CMS hasn't published where this year's people live, and this ACO isn't in last year's county file. So it gets no comparison.",
  hidden_counties:
    "Less than 90% of this ACO's person-years are in counties with a published rate. So it gets no comparison.",
} as const;
export type NoFigure = keyof typeof NO_FIGURE;

/** data/aco/market.json, one year. Ratios to the typical ACO, and to the typical ACO's counties. */
export interface MarketYear {
  market_year: number;
  aco_id: string[];
  own_share: number[];
  measures: Partial<Record<MarketKey, { aco: number[]; market: number[] }>>;
  missing: Record<string, NoFigure>;
}

export interface Ratios {
  aco: number;
  market: number;
}
export interface LocalMarket {
  marketYear: number;
  keys: MarketKey[];
  /** Columns in the same order, so the page stays small. */
  ids: string[];
  names: string[];
  rates: MarketYear["measures"];
  /** Share of its counties' Original Medicare people who are the ACO's own. */
  ownShare: number | null;
  reason: NoFigure | null;
}

export function localMarket(
  t: MarketYear,
  id: string,
  nameOf: (id: string) => string,
): LocalMarket {
  const i = t.aco_id.indexOf(id);
  return {
    marketYear: t.market_year,
    keys: (Object.keys(MARKET_LABELS) as MarketKey[]).filter((k) => k in t.measures),
    ids: t.aco_id,
    names: t.aco_id.map(nameOf),
    rates: t.measures,
    ownShare: i < 0 ? null : t.own_share[i]!,
    reason: i < 0 ? t.missing[id]! : null,
  };
}

/** One measure, a row an ACO. */
export const ratiosOf = (m: Pick<LocalMarket, "ids" | "names" | "rates">, key: MarketKey) =>
  m.ids.map((id, i) => ({
    id,
    name: m.names[i]!,
    aco: m.rates[key]!.aco[i]!,
    market: m.rates[key]!.market[i]!,
  }));

interface Slope {
  estimate: number;
  low: number;
  high: number;
}
/** data/aco/model_results.json, under market.measures. */
export interface MarketResult {
  by_year: Record<string, { composition: number; with_market: number }>;
  slope: Slope;
  slope_small_part: Slope;
  slope_without_itself: Slope;
  lagged: { correlation: Record<string, number> };
  rules: Record<string, boolean>;
  added_rules: Record<string, boolean>;
  shown: boolean;
  may_split: boolean;
  may_lag: boolean;
}

const RULE_TEXT: Record<string, (m: MarketResult) => string> = {
  adds_something: () => "adds too little beyond who it serves",
  not_its_own_shadow: () => "fades where the ACO is a small part of its market",
  travels: () => "fails on a later year",
  local_not_just_state: () => "is only its state",
  placebo: () => "a shuffled market does as well",
  without_itself: (m) =>
    `keeps ${(m.slope_without_itself.estimate / m.slope.estimate).toFixed(3)} of its slope with the ACO's own people taken out, against 0.75 needed`,
  local_without_itself: () => "is only its state once its own people are taken out",
  beyond_cost_score: () => "adds too little beyond sickness",
};

/** What a measure failed, in words, or none. */
export const marketFailures = (m: MarketResult): string[] =>
  Object.entries({ ...m.rules, ...m.added_rules })
    .filter(([, ok]) => !ok)
    .map(([k]) => RULE_TEXT[k]?.(m) ?? k);

/** One line on a measure's verdict. */
export function marketWhy(m: MarketResult): string {
  const failed = marketFailures(m);
  if (failed.length) {
    const firstPassed = Object.values(m.rules).every(Boolean);
    return `Not shown: ${failed.join("; ")}.${firstPassed ? " It passed every rule set before the fit." : ""}`;
  }
  const r = Object.values(m.lagged.correlation).map((v) => v.toFixed(3));
  return `Passed every rule.${m.may_lag ? "" : ` A year-old market isn't close enough: it correlates ${r.join(" and ")} with the current one, and 0.95 was needed.`}`;
}

type Verdicts = Record<string, { shown: boolean; may_lag: boolean }>;

export function notShown(verdicts: Verdicts, lagged: boolean) {
  const names = (keep: (v: Verdicts[string]) => boolean) =>
    (Object.keys(MARKET_LABELS) as MarketKey[])
      .filter((k) => verdicts[k] && keep(verdicts[k]))
      .map((k) => MARKET_LABELS[k]);
  return {
    failed: names((v) => !v.shown),
    stale: lagged ? names((v) => v.shown && !v.may_lag) : [],
  };
}

// Rounded by size, so 11.5% reads the same above as below.
const points = (ratio: number) => Math.sign(ratio - 1) * Math.round(Math.abs(ratio - 1) * 100);
const near = (ratio: number) => Math.abs(points(ratio)) <= 2;

export function against(ratio: number): string {
  if (near(ratio)) return "about typical";
  const n = points(ratio);
  return `${Math.abs(n)}% ${n > 0 ? "above" : "below"} typical`;
}

/** Where the two ratios put an ACO. It describes; it never says one made the other. */
export function place({ aco, market }: Ratios): string {
  const word = (r: number) => (near(r) ? "typical" : r > 1 ? "higher" : "lower");
  const own = word(aco);
  return `${own[0]!.toUpperCase()}${own.slice(1)}, in a ${word(market)} area`;
}

/**
 * Half the log width of an axis with typical in the middle: holds 98% of ACOs and this one, so a
 * few extremes can't squash the rest. Anything beyond is drawn at the edge.
 */
export function halfSpan(ratios: number[], mine: number): number {
  const far = ratios.map((r) => Math.abs(Math.log(r))).sort((a, b) => a - b);
  const most = far[Math.floor((far.length - 1) * 0.98)] ?? 0;
  return Math.max(most, Math.abs(Math.log(mine))) * 1.06;
}
