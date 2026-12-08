export type MarketKey =
  | "admissions"
  | "snf_discharges"
  | "snf_length_of_stay"
  | "ed_visits"
  | "spend_total"
  | "spend_inpatient_short_term"
  | "spend_snf"
  | "spend_outpatient"
  | "spend_home_health"
  | "spend_hospice";

export const MARKET_LABELS: Record<MarketKey, string> = {
  admissions: "Admissions",
  snf_discharges: "Nursing-facility stays",
  snf_length_of_stay: "Nursing-facility length of stay",
  ed_visits: "ER visits",
  spend_total: "Total spend",
  spend_inpatient_short_term: "Acute hospital spending",
  spend_snf: "Nursing-facility spending",
  spend_outpatient: "Hospital outpatient spending",
  spend_home_health: "Home health spending",
  spend_hospice: "Hospice spending",
};

/** The results-file columns behind each ACO rate. */
export const MARKET_FIELDS: Record<MarketKey, string> = {
  admissions: "ADM",
  snf_discharges: "P_SNF_ADM",
  snf_length_of_stay: "SNF_LOS",
  ed_visits: "P_EDV_Vis",
  spend_total: "ABtotExp",
  spend_inpatient_short_term: "CapAnn_INP_S_trm",
  spend_snf: "CapAnn_SNF",
  spend_outpatient: "CapAnn_OPD",
  spend_home_health: "CapAnn_HHA",
  spend_hospice: "CapAnn_HSP",
};

/** The county file's columns, for the source line. */
export const COUNTY_FIELDS: Record<MarketKey, string> = {
  admissions: "IP_CVRD_STAYS_PER_1000_BENES",
  snf_discharges: "SNF_CVRD_STAYS_PER_1000_BENES",
  snf_length_of_stay: "SNF_CVRD_DAYS_PER_1000_BENES ÷ SNF_CVRD_STAYS_PER_1000_BENES",
  ed_visits: "ER_VISITS_PER_1000_BENES",
  spend_total: "TOT_MDCR_PYMT_PC",
  spend_inpatient_short_term: "IP_MDCR_PYMT_PC",
  spend_snf: "SNF_MDCR_PYMT_PC",
  spend_outpatient: "OP_MDCR_PYMT_PC",
  spend_home_health: "HH_MDCR_PYMT_PC",
  spend_hospice: "HOSPC_MDCR_PYMT_PC",
};

/** Settings with a price in the county file: paid over standardized. */
export type PriceKey = "total" | "inpatient" | "snf" | "outpatient" | "home_health" | "hospice";
export const PRICE_LABELS: Record<PriceKey, string> = {
  total: "All care",
  inpatient: "Hospital stays",
  snf: "Nursing facilities",
  outpatient: "Hospital outpatient",
  home_health: "Home health",
  hospice: "Hospice",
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
  /** Null where under 90% of the ACO's person-years are in counties with that rate. */
  measures: Partial<Record<MarketKey, { aco: (number | null)[]; market: (number | null)[] }>>;
  /** Part 2: the rate typical of ACOs with patients and a market like its own, in its own units. */
  expected: Partial<Record<MarketKey, (number | null)[]>>;
  prices: Partial<Record<PriceKey, (number | null)[]>>;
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
  /** This ACO's part-2 expected rates, where they passed. */
  expected: Partial<Record<MarketKey, number>>;
  /** This ACO's ratios, where covered. */
  mine: Partial<Record<MarketKey, Ratios>>;
  /** Medicare's prices in its counties against the country: paid over standardized. */
  prices: Partial<Record<PriceKey, number>>;
}

export function localMarket(
  t: MarketYear,
  id: string,
  nameOf: (id: string) => string,
): LocalMarket {
  const i = t.aco_id.indexOf(id);
  const keys = (Object.keys(MARKET_LABELS) as MarketKey[]).filter((k) => k in t.measures);
  const pick = <K extends string>(cols: Partial<Record<K, (number | null)[]>>) =>
    i < 0
      ? {}
      : (Object.fromEntries(
          Object.entries(cols).flatMap(([k, v]) => {
            const x = (v as (number | null)[])[i];
            return x == null ? [] : [[k, x]];
          }),
        ) as Partial<Record<K, number>>);
  const mine: Partial<Record<MarketKey, Ratios>> = {};
  if (i >= 0) {
    for (const k of keys) {
      const aco = t.measures[k]!.aco[i];
      const market = t.measures[k]!.market[i];
      if (aco != null && market != null) mine[k] = { aco, market };
    }
  }
  return {
    marketYear: t.market_year,
    keys,
    ids: t.aco_id,
    names: t.aco_id.map(nameOf),
    rates: t.measures,
    ownShare: i < 0 ? null : t.own_share[i]!,
    reason: i < 0 ? t.missing[id]! : null,
    expected: pick(t.expected ?? {}),
    mine,
    prices: pick(t.prices ?? {}),
  };
}

/** One measure, a row an ACO, leaving out ACOs not covered for it. */
export const ratiosOf = (m: Pick<LocalMarket, "ids" | "names" | "rates">, key: MarketKey) =>
  m.ids.flatMap((id, i) => {
    const aco = m.rates[key]!.aco[i];
    const market = m.rates[key]!.market[i];
    return aco == null || market == null ? [] : [{ id, name: m.names[i]!, aco, market }];
  });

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
