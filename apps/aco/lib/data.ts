import "server-only";
import y2014 from "../../../data/aco/json/2014.json";
import y2015 from "../../../data/aco/json/2015.json";
import y2016 from "../../../data/aco/json/2016.json";
import y2017 from "../../../data/aco/json/2017.json";
import y2018 from "../../../data/aco/json/2018.json";
import y2019 from "../../../data/aco/json/2019.json";
import y2019A from "../../../data/aco/json/2019A.json";
import y2020 from "../../../data/aco/json/2020.json";
import y2021 from "../../../data/aco/json/2021.json";
import y2022 from "../../../data/aco/json/2022.json";
import y2023 from "../../../data/aco/json/2023.json";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import models from "../../../data/aco/model_results.json";
import q2022 from "../../../data/aco/json/quality/2022.json";
import q2023 from "../../../data/aco/json/quality/2023.json";
import q2024 from "../../../data/aco/json/quality/2024.json";
import q2025 from "../../../data/aco/json/quality/2025.json";
import caseMixFile from "../../../data/aco/case_mix.json";
import marketFile from "../../../data/aco/market.json";
import measures from "../../../data/aco/json/quality/measures.json";
import missingFile from "../../../data/aco/json/missing.json";
import { grossModel, scenarioBaseline } from "./baseline";
import { localMarket, type LocalMarket, type MarketYear } from "./market";
import { fairReach, reachPreset, type Reach } from "./match";
import {
  COMPOSITION,
  DEFAULT_CRITERIA,
  metricOf,
  METRICS,
  peersOn,
  toRow,
  type Basis,
  type MetricKey,
  type Mine,
  type Row,
} from "./performance";
import { qualityTable, type MeasureInfo, type QualityFile } from "./quality";
import { rowsOf } from "./rows";
import { median } from "./peers";
import { periodLabel, type SeriesPoint } from "./series";
import { YEARS, type AcoYear, type ListRow, type Year } from "./types";

const FILES: Record<string, unknown> = {
  "2014": y2014,
  "2015": y2015,
  "2016": y2016,
  "2017": y2017,
  "2018": y2018,
  "2019": y2019,
  "2019A": y2019A,
  "2020": y2020,
  "2021": y2021,
  "2022": y2022,
  "2023": y2023,
  "2024": y2024,
  "2025": y2025,
};

const cache = new Map<string, AcoYear[]>();

function load(period: string): AcoYear[] {
  let rows = cache.get(period);
  if (!rows) {
    rows = rowsOf(FILES[period]) as AcoYear[];
    cache.set(period, rows);
  }
  return rows;
}

export const acosIn = (year: Year): AcoYear[] => load(String(year));

export const findAco = (id: string, year: Year): AcoYear | undefined =>
  acosIn(year).find((r) => r.aco_id === id);

/** What the scenario engine needs from the fitted models: one place, so every figure agrees. */
export const ED_COST = models.changes.spend.coefficients.ed_not_admitted;
export const GROSS_MODELS = [
  grossModel(models.changes.gross),
  grossModel(models.sensitivity.gross.without_outliers),
];
/** For pages that show one figure and no range. */
export const HEADLINE_MODEL = GROSS_MODELS.slice(0, 1);

/**
 * The list's upside figure: the smaller of two bases. Null where there is no fair match. The list
 * prices the top quarter; the front page also gives the peer median and the best tenth.
 */
export function upsideOf(r: AcoYear, year: Year, percentile: 50 | 75 | 90 = 75): Reach | null {
  const all = performanceRows(year);
  const me = all.find((x) => x.id === r.aco_id);
  // Left mid-year: no full-year rates, so nothing to price.
  if (!me) return null;
  const baseline = scenarioBaseline(r);
  const mine = caseMixOf(r.aco_id, year);
  const against = (basis: Basis) =>
    reachPreset(
      me,
      peersOn(basis, me, all, DEFAULT_CRITERIA, mine),
      baseline,
      ED_COST,
      HEADLINE_MODEL,
      percentile,
    );
  return fairReach(against("contract"), against("patients"));
}

export function listRows(year: Year): ListRow[] {
  const { periods } = rateHistory(year);
  const byPeriod = periods.map(
    (p) => new Map(load(p).map((r) => [r.aco_id, Math.round(r.savings_rate * 1e4) / 1e4])),
  );
  return acosIn(year).map((r) => {
    const up = upsideOf(r, year);
    return {
      rates: byPeriod.map((m) => m.get(r.aco_id) ?? null),
      upside: up && up.net,
      upside_observed: up && (up.net < 1 ? 0 : up.observed),
      upside_lever: up?.gaps[0] ? metricOf(up.gaps[0].metric).label : null,

      aco_id: r.aco_id,
      aco_name: r.aco_name,
      track: r.track,
      risk_model: r.risk_model,
      revenue_category: r.revenue_category,
      service_area_states: r.service_area_states,
      assigned_beneficiaries: r.assigned_beneficiaries,
      savings_rate: r.savings_rate,
      benchmark_minus_expenditure: r.benchmark_minus_expenditure,
      earned_savings_loss: r.earned_savings_loss,
      quality_score: r.quality_score,
      met_quality_standard: r.met_quality_standard,
    };
  });
}

/** PY2013 is left out of trends: it covers 12 to 21 months (plan definition 4). */
export function history(id: string): AcoYear[] {
  return Object.keys(FILES)
    .sort()
    .flatMap((period) => load(period).filter((r) => r.aco_id === id));
}

const QUALITY: Record<Year, QualityFile> = {
  2022: q2022 as QualityFile,
  2023: q2023 as QualityFile,
  2024: q2024 as QualityFile,
  2025: q2025 as QualityFile,
};
const MEASURES = measures as Record<string, MeasureInfo>;

export const qualityOf = (id: string, year: Year) => qualityTable(QUALITY[year], id, MEASURES);

export { models, MEASURES };

type Column = (number | null)[];
interface CaseMixYear {
  aco_id: string[];
  similar: (number[] | null)[];
  composition: Record<string, Column>;
  noise: Record<string, Column>;
  expected: Record<string, Column>;
  se: Record<string, Column>;
}
const CASE_MIX = caseMixFile as unknown as Record<string, CaseMixYear>;

const at = (
  columns: Record<string, Column>,
  i: number,
): Partial<Record<MetricKey, number | null>> =>
  Object.fromEntries(
    METRICS.flatMap((m) => (m.key in columns ? [[m.key, columns[m.key]![i] ?? null]] : [])),
  );

export function caseMixOf(id: string, year: Year): Mine {
  const t = CASE_MIX[String(year)]!;
  const i = t.aco_id.indexOf(id);
  return {
    similar: t.similar[i]?.map((j) => t.aco_id[j]!) ?? null,
    noise: at(t.noise, i),
    modeledNoise: at(t.se, i),
  };
}

const MARKET = marketFile as unknown as Record<string, MarketYear>;

export const marketOf = (id: string, year: Year): LocalMarket => {
  const names = new Map(acosIn(year).map((r) => [r.aco_id, r.aco_name]));
  return localMarket(MARKET[String(year)]!, id, (x) => names.get(x)!);
};

const rowCache = new Map<Year, Row[]>();

/** Every full-year ACO, plus `keep` even if it left mid-year, ready for peer comparison. */
export function performanceRows(year: Year, keep?: string): Row[] {
  let rows = rowCache.get(year);
  const build = (r: AcoYear) => {
    const q = QUALITY[year];
    const readmissions = q["Measure_479"]?.[q.aco_id.indexOf(r.aco_id)];
    const t = CASE_MIX[String(year)]!;
    const i = t.aco_id.indexOf(r.aco_id);
    const shares = COMPOSITION.map((c) => t.composition[c.key]![i] ?? null);
    return toRow(
      r,
      typeof readmissions === "number" ? readmissions : null,
      at(t.expected, i),
      shares.some((v) => v === null) ? null : (shares as number[]),
    );
  };
  if (!rows) {
    rows = acosIn(year)
      .filter((r) => !r.mid_year_termination)
      .map(build);
    rowCache.set(year, rows);
  }
  const extra = keep && !rows.some((r) => r.id === keep) && findAco(keep, year);
  return extra ? [...rows, build(extra)] : rows;
}

const PERIODS = Object.keys(FILES).sort();
const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const typicalCache = new Map<string, Map<string, number | null>>();

/** The median ACO's figure in each period, for whatever `pick` reads. Cached by `key`. */
function typicalBy(key: string, pick: (r: AcoYear) => unknown): Map<string, number | null> {
  let out = typicalCache.get(key);
  if (!out) {
    out = new Map(PERIODS.map((p) => [p, median(load(p).flatMap((r) => number(pick(r)) ?? []))]));
    typicalCache.set(key, out);
  }
  return out;
}

/**
 * One ACO's figure in every period it reported, PY2014 on, beside the typical ACO's. PY2013 is
 * left out: it covers 12 to 21 months.
 */
export function seriesOf(id: string, key: string, pick: (r: AcoYear) => unknown): SeriesPoint[] {
  const typical = typicalBy(key, pick);
  return history(id).map((r) => ({
    period: r.period,
    label: periodLabel(r.period),
    value: number(pick(r)),
    typical: typical.get(r.period) ?? null,
  }));
}

/** A program-wide figure for every period: `of` turns that period's ACOs into one number. */
export function programSeries(of: (rows: AcoYear[]) => number): SeriesPoint[] {
  return PERIODS.map((p) => ({
    period: p,
    label: periodLabel(p),
    value: of(load(p)),
    typical: null,
  }));
}

/** The periods up to `year`, with the typical ACO's savings rate in each, for the list's history. */
export function rateHistory(year: Year) {
  const periods = PERIODS.filter((p) => p.slice(0, 4) <= String(year));
  const typical = typicalBy("savings_rate", (r) => r.savings_rate);
  const round = (n: number | null | undefined) => (n == null ? null : Math.round(n * 1e4) / 1e4);
  return { periods, typical: periods.map((p) => round(typical.get(p))) };
}

/** A figure from the quality file (PY2022–25), or null where CMS published none. */
export function qualityValue(id: string, year: Year, column: string): number | null {
  const q = QUALITY[year];
  const v = q[column]?.[q.aco_id.indexOf(id)];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Whether CMS published this quality-file column in that year at all. */
export const qualityHas = (year: Year, column: string) => column in QUALITY[year];

/** One quality-file figure each year PY2022–25, beside the typical ACO's. */
export function qualitySeries(id: string, column: string): SeriesPoint[] {
  return [...YEARS].reverse().flatMap((y) => {
    const q = QUALITY[y];
    const col = q[column];
    if (!col) return [];
    const i = q.aco_id.indexOf(id);
    const v = i >= 0 ? col[i] : null;
    return [
      {
        period: String(y),
        label: String(y),
        value: typeof v === "number" ? v : null,
        typical: median(col.filter((x): x is number => typeof x === "number")),
      },
    ];
  });
}

type MissingFile = Record<string, Record<string, Record<string, string[]>>>;
const MISSING = missingFile as unknown as MissingFile;

/** Why CMS left a figure blank: "suppressed" (a small group), "not_applicable", and so on. */
export function missingReason(id: string, period: string, field: string): string | null {
  const reasons = MISSING[period]?.[field];
  if (!reasons) return null;
  for (const [reason, ids] of Object.entries(reasons)) if (ids.includes(id)) return reason;
  return null;
}
