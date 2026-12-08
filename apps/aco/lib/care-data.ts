import "server-only";
import {
  CARE_METRICS,
  careStat,
  NETWORK,
  networkKind,
  num,
  POPULATION,
  riskScore,
  SPEND_PARTS,
  type CareStat,
  type QualityExtra,
} from "./care";
import {
  acosIn,
  caseMixOf,
  findAco,
  marketOf,
  missingReason,
  performanceRows,
  qualityHas,
  qualitySeries,
  qualityValue,
  seriesOf,
} from "./data";
import { median } from "./peers";
import { choosePeers, DEFAULT_CRITERIA, type MetricKey } from "./performance";
import type { SeriesPoint } from "./series";
import type { AcoYear, Year } from "./types";

export type BasisKey = "all" | "similar" | "contract" | "state";

export interface CareBasis {
  key: BasisKey;
  label: string;
  /** Who is in it, in a few words. */
  detail: string;
  /** The group inside a sentence: "Against the typical ACO …". */
  against: string;
  n: number;
}

export interface CareRow {
  key: string;
  value: number | null;
  /** Why CMS left it blank, if it did. */
  reason: string | null;
  stats: Partial<Record<BasisKey, CareStat>>;
  series: SeriesPoint[];
  /** A case-mix model's prediction for people like its own, only where the model passed. */
  expected: number | null;
  /** What ACOs with patients and a market like its own use, only where part 2 passed. */
  market: number | null;
  caveat: string | null;
}

export interface ShareRow {
  key: string;
  value: number | null;
  reason: string | null;
  typical: Partial<Record<BasisKey, number | null>>;
}

export interface CareContext {
  year: Year;
  bases: CareBasis[];
  metrics: CareRow[];
  spend: {
    total: number | null;
    totalTypical: Partial<Record<BasisKey, number | null>>;
    ambulance: number | null;
    parts: ShareRow[];
  };
  population: ShareRow[];
  risk: {
    score: number | null;
    by3: number | null;
    typical: Partial<Record<BasisKey, number | null>>;
    series: SeriesPoint[];
  };
  network: CareRow[];
  kind: "hospital" | "physician" | null;
  /** Acute care, critical access and teaching hospitals taking part. */
  hospitalCount: number;
}

const extraOf = (id: string, year: Year): QualityExtra => ({
  readmissions: qualityValue(id, year, "Measure_479"),
  uamcc: qualityValue(id, year, "Measure_484"),
});

/** The groups an ACO is compared with. Each leaves the ACO out, and anyone who left mid-year. */
export function basesOf(aco: AcoYear, year: Year): { basis: CareBasis; rows: AcoYear[] }[] {
  const id = aco.aco_id;
  const full = acosIn(year).filter((r) => r.aco_id !== id && !r.mid_year_termination);
  const byId = new Map(full.map((r) => [r.aco_id, r]));
  const pick = (ids: Iterable<string>) => [...ids].flatMap((x) => byId.get(x) ?? []);

  const rows = performanceRows(year, id);
  const me = rows.find((r) => r.id === id)!;
  const contract = pick(choosePeers(me, rows, DEFAULT_CRITERIA).map((r) => r.id));
  const similar = pick(caseMixOf(id, year).similar ?? []);
  const states = aco.service_area_states ?? [];
  const state = full.filter((r) => r.service_area_states?.some((s) => states.includes(s)));

  const out: { basis: CareBasis; rows: AcoYear[] }[] = [
    {
      basis: {
        key: "all",
        label: "All ACOs",
        detail: `every ACO in ${year}`,
        against: "the typical ACO",
        n: full.length,
      },
      rows: full,
    },
    {
      basis: {
        key: "similar",
        label: "Similar patients",
        detail:
          "the 30 ACOs whose people are most like its own in age, disability, dual coverage and health",
        against: "the typical ACO with patients like its own",
        n: similar.length,
      },
      rows: similar,
    },
    {
      basis: {
        key: "contract",
        label: "Similar contract",
        detail: "same track family, revenue category and size band",
        against: "the typical ACO on a similar contract",
        n: contract.length,
      },
      rows: contract,
    },
    {
      basis: {
        key: "state",
        label: states.length === 1 ? `Also in ${states[0]}` : "Same states",
        detail: states.length
          ? `ACOs that also serve ${states.join(" or ")}`
          : "no service area published",
        against: `the typical ACO that also serves ${states.join(" or ")}`,
        n: state.length,
      },
      rows: state,
    },
  ];
  return out.filter((b) => b.rows.length >= 10);
}

const typicalOf = (rows: AcoYear[], of: (r: AcoYear) => number | null) =>
  median(rows.flatMap((r) => of(r) ?? []));

/** Everything the Care use tab and the summary's scorecard show for one ACO and year. */
export function careContext(id: string, year: Year): CareContext | null {
  const aco = findAco(id, year);
  if (!aco) return null;
  const period = String(year);
  const groups = basesOf(aco, year);
  const extras = new Map(acosIn(year).map((r) => [r.aco_id, extraOf(r.aco_id, year)]));
  const none: QualityExtra = { readmissions: null, uamcc: null };
  const expected = performanceRows(year, id).find((r) => r.id === id)?.expected ?? {};
  const atMarket: Partial<Record<string, number>> = marketOf(id, year).expected;

  const statsFor = (
    of: (r: AcoYear) => number | null,
    better: "higher" | "lower" | null,
  ): Partial<Record<BasisKey, CareStat>> =>
    Object.fromEntries(groups.map((g) => [g.basis.key, careStat(of(aco), g.rows.map(of), better)]));
  const typicalFor = (of: (r: AcoYear) => number | null) =>
    Object.fromEntries(groups.map((g) => [g.basis.key, typicalOf(g.rows, of)]));

  // Measure_484 ends with PY2024; a year without the column gets no row, not a blank.
  const shown = CARE_METRICS.filter(
    (m) => !["readmissions", "uamcc"].includes(m.key) || qualityHas(year, m.field),
  );
  const metrics: CareRow[] = shown.map((m) => {
    const of = (r: AcoYear) => m.of(r, extras.get(r.aco_id) ?? none);
    const fromQuality = m.key === "readmissions" || m.key === "uamcc";
    const value = of(aco);
    // A plain CMS column has a missing reason; a figure built from two doesn't.
    const reasonField = !fromQuality && /^[A-Za-z_]+$/.test(m.field) ? m.key : null;
    return {
      key: m.key,
      value,
      reason: value === null && reasonField ? missingReason(id, period, reasonField) : null,
      stats: statsFor(of, m.better),
      // Up to the year on screen, like every other history in the app.
      series: (fromQuality
        ? qualitySeries(id, m.field)
        : seriesOf(id, `care:${m.key}`, (r) => m.of(r, none))
      ).filter((p) => p.period <= period),
      expected: num(expected[m.key as MetricKey]),
      market: atMarket[m.key] ?? null,
      caveat: m.caveat?.(aco) ?? null,
    };
  });

  const network: CareRow[] = NETWORK.map((f) => ({
    key: f.key,
    value: f.of(aco),
    reason: null,
    stats: statsFor(f.of, null),
    series: [],
    expected: null,
    market: null,
    caveat: null,
  }));

  const perPerson = (r: AcoYear) => (r.person_years ? r.expenditure_total / r.person_years : null);
  const shareRow = (key: string, of: (r: AcoYear) => number | null, field?: string): ShareRow => {
    const value = of(aco);
    return {
      key,
      value,
      reason: value === null && field ? missingReason(id, period, field) : null,
      typical: typicalFor(of),
    };
  };

  return {
    year,
    bases: groups.map((g) => g.basis),
    metrics,
    spend: {
      total: perPerson(aco),
      totalTypical: typicalFor(perPerson),
      ambulance: num(aco.spend_ambulance),
      parts: SPEND_PARTS.map((p) => shareRow(p.key, (r) => num(r[p.key]), p.key)),
    },
    population: POPULATION.map((p) => shareRow(p.key, p.of, populationField(p.key))),
    risk: {
      score: riskScore(aco),
      by3: riskScore(aco, "hcc_by3"),
      typical: typicalFor((r) => riskScore(r)),
      series: seriesOf(id, "care:risk", (r) => riskScore(r)).filter(
        (p) => p.period >= "2022" && p.period <= period,
      ),
    },
    network,
    kind: networkKind(aco),
    hospitalCount: ["hospitals", "critical_access_hospitals", "eta_hospitals"].reduce(
      (t, k) => t + (num(aco[k]) ?? 0),
      0,
    ),
  };
}

/** The count a population share is built from, where it is one. */
function populationField(key: string): string | undefined {
  const fields: Record<string, string> = {
    under_65: "beneficiaries_under_65",
    "65_74": "beneficiaries_65_74",
    "75_84": "beneficiaries_75_84",
    "85_plus": "beneficiaries_85_plus",
    female: "beneficiaries_female",
    male: "beneficiaries_male",
    white: "beneficiaries_white",
    black: "beneficiaries_black",
    hispanic: "beneficiaries_hispanic",
    asian: "beneficiaries_asian",
    native: "beneficiaries_native",
    other_race: "beneficiaries_other_race",
    unknown_race: "beneficiaries_unknown_race",
  };
  return fields[key];
}
