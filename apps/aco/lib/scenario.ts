import {
  DEFAULT_OFFSET,
  runScenario,
  type GrossModel,
  type Levers,
  type PaymentResult,
  type QualityStandard,
} from "@dwl/mssp-rules";
import { engineMatches, scenarioBaseline } from "./baseline";
import { YEARS, type AcoYear, type Year } from "./types";

/** What `/api/scenario` reads. The caller is the agent's scenario tool in services/api (ADR-004). */
const FRACTIONS = {
  admissions: "admissions",
  snf_stays: "snfStays",
  snf_length_of_stay: "snfLengthOfStay",
  ed_visits: "edVisits",
  risk_score: "riskScore",
} as const satisfies Record<string, keyof Levers>;
const STANDARDS: QualityStandard[] = ["met", "alternative", "not_met"];
const KNOWN = [
  "aco",
  "year",
  ...Object.keys(FRACTIONS),
  "quality_standard",
  "quality_score",
  "program_cost",
];

export interface Reply {
  status: number;
  body: Record<string, unknown>;
}
interface Data {
  find: (id: string, year: Year) => AcoYear | undefined;
  ed: { estimate: number; se: number };
  observed: GrossModel[];
}

class Refused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
const bad = (message: string) => new Refused(400, "bad_request", message);

export function scenarioReply(query: URLSearchParams, data: Data): Reply {
  try {
    return { status: 200, body: answer(query, data) };
  } catch (e) {
    const refused = e instanceof RangeError ? bad(e.message) : e;
    if (!(refused instanceof Refused)) throw e;
    return {
      status: refused.status,
      body: { error: { code: refused.code, message: refused.message } },
    };
  }
}

function answer(query: URLSearchParams, { find, ed, observed }: Data) {
  for (const key of new Set(query.keys())) {
    // A misspelled lever would otherwise look like one that changes nothing.
    if (!KNOWN.includes(key)) throw bad(`unknown parameter ${key}`);
    if (query.getAll(key).length > 1) throw bad(`${key} is given twice`);
  }
  const year = YEARS.find((y) => String(y) === query.get("year"));
  if (!year) {
    throw new Refused(400, "unsupported_year", `year must be one of ${[...YEARS].join(", ")}`);
  }
  const row = find(query.get("aco") ?? "", year);
  if (!row) throw new Refused(404, "unknown_aco", `no such ACO in PY${year}`);
  if (row.mid_year_termination) {
    throw new Refused(422, "left_mid_year", "this ACO left mid-year, so it has no full-year rates");
  }

  const baseline = scenarioBaseline(row);
  const levers: Levers = {};
  for (const [name, lever] of Object.entries(FRACTIONS)) {
    const value = number(query, name);
    if (value !== undefined) levers[lever] = value;
  }
  const cost = number(query, "program_cost");
  if (cost !== undefined) levers.programCost = cost;
  if (levers.riskScore && !baseline.risk) {
    throw new Refused(
      422,
      "risk_not_available",
      "CMS doesn't publish every input to this ACO's risk cap",
    );
  }
  const standard = query.get("quality_standard");
  const score = number(query, "quality_score");
  if (standard !== null && !STANDARDS.includes(standard as QualityStandard)) {
    throw bad(`quality_standard must be one of ${STANDARDS.join(", ")}`);
  }
  if (standard !== null || score !== undefined) {
    levers.quality = {
      standard: (standard as QualityStandard | null) ?? baseline.payment.quality.standard,
      score: score ?? baseline.payment.quality.score,
    };
  }
  if (Object.keys(levers).length === 0) throw bad("give at least one lever");

  const r = runScenario(baseline, levers, { ed, observed });
  return {
    aco_id: row.aco_id,
    period: row.period,
    track: row.track,
    inputs: {
      benchmark_total: row.benchmark_total,
      expenditure_total: row.expenditure_total,
      earned_savings_loss: row.earned_savings_loss,
    },
    engine_matches_cms: engineMatches(row.earned_savings_loss, r.baseline.netSavings),
    guardrail: baseline.payment.guardrail ?? false,
    // Only the changes asked for, as the engine read them.
    levers: Object.fromEntries(
      KNOWN.slice(2).flatMap((k) => {
        const v = query.get(k);
        return v === null ? [] : [[k, k === "quality_standard" ? v : Number(v)]];
      }),
    ),
    returning_care: DEFAULT_OFFSET,
    baseline: payment(r.baseline, baseline.payment.benchmark),
    scenario: payment(r.scenario, r.scenarioBenchmark),
    spend_change: cents(r.spendChange),
    benchmark_change: cents(r.benchmarkChange),
    risk_capped: r.riskCapped,
    net: cents(r.net),
    change: cents(r.change),
    low: cents(r.low),
    high: cents(r.high),
    steps: r.steps.map((s) => ({ ...s, change: cents(s.change) })),
    observed: r.observed && {
      net: cents(r.observed.net),
      low: cents(r.observed.low),
      high: cents(r.observed.high),
    },
  };
}

// The last bits of a float can differ between machines; a cent doesn't. `+ 0` drops negative zero.
const cents = (n: number) => Math.round(n * 100) / 100 + 0;

function payment(p: PaymentResult, benchmark: number) {
  return {
    benchmark: cents(benchmark),
    gross: cents(p.gross),
    rate: p.rate,
    net_savings: cents(p.netSavings),
    medicare_net: cents(p.medicareNet),
    outcome: p.outcome,
    rule: p.rule,
    loss_limit_basis: p.lossLimitBasis,
  };
}

function number(query: URLSearchParams, name: string): number | undefined {
  const text = query.get(name);
  if (text === null) return undefined;
  if (!/^-?\d{1,12}(\.\d{1,9})?$/.test(text)) throw bad(`${name} must be a plain number`);
  return Number(text);
}
