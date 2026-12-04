import { calculatePayment } from "./payment";
import { applyRiskCap, ENROLLMENT_TYPES, type ByType, type RiskProfile } from "./risk";
import type { PaymentInput, PaymentResult } from "./types";

export interface ScenarioBaseline {
  payment: PaymentInput;
  personYears: number;
  /** Per 1,000 person-years. */
  admissions: number;
  snfStays: number;
  /** ED visits that didn't end in admission, so inpatient spend isn't counted twice. */
  edNotAdmitted: number;
  /** Dollars per person-year. */
  inpatientSpend: number;
  snfSpend: number;
  /** Needed for the risk lever. Published only for agreements starting 2024 or later. */
  risk?: RiskProfile;
}

/** Relative changes are fractions: -0.1 is 10% fewer. */
export interface Levers {
  admissions?: number;
  snfStays?: number;
  snfLengthOfStay?: number;
  edVisits?: number;
  quality?: PaymentInput["quality"];
  /** Relative change in every enrollment type's documented risk score. */
  riskScore?: number;
  /** Dollars a year, taken off after every rule. */
  programCost?: number;
}

/**
 * How gross savings per person-year moved with +1 per 1,000 in each of admissions, SNF stays and ED
 * visits not admitted, across ACOs. From data/aco/model_results.json. An association, not a cause.
 */
export interface GrossModel {
  coefficients: [number, number, number];
  covariance: number[][];
}

export interface ObservedResult {
  /** From the first model. */
  net: number;
  /** Widest 10th–90th percentiles across the models: error in the average link, not ACO-to-ACO spread. */
  low: number;
  high: number;
}

export interface ScenarioOptions {
  /** Spend per person-year for +1 ED visit per 1,000, from data/aco/model_results.json. */
  ed: { estimate: number; se: number };
  /** Share of avoided inpatient and SNF spend that returns as other care. An assumption: docs/methods/aco-returning-care.md. */
  offset?: { low: number; base: number; high: number };
  draws?: number;
  /** First is the headline; the rest are stress tests that widen the range. */
  observed?: GrossModel[];
}

export const DEFAULT_OFFSET = { low: 0.1, base: 0.25, high: 0.5 };

export interface ScenarioStep {
  lever: "utilization" | "quality" | "risk" | "program_cost";
  /** Change in net savings when this lever is added to those before it. Order matters. */
  change: number;
}

export interface ScenarioResult {
  baseline: PaymentResult;
  scenario: PaymentResult;
  scenarioBenchmark: number;
  spendChange: number;
  benchmarkChange: number;
  riskCapped: boolean;
  /** Net savings after program cost. */
  net: number;
  change: number;
  /** 10th and 90th percentiles over the offset and the ED estimate only. Not a forecast. */
  low: number;
  high: number;
  steps: ScenarioStep[];
  /** Net savings if gross moved as it did across ACOs. Null when no lever it covers changed. */
  observed: ObservedResult | null;
}

interface Draw {
  offset: number;
  ed: number;
}

export function runScenario(
  base: ScenarioBaseline,
  levers: Levers,
  options: ScenarioOptions,
): ScenarioResult {
  validate(base, levers);
  const offset = options.offset ?? DEFAULT_OFFSET;
  const central: Draw = { offset: offset.base, ed: options.ed.estimate };
  const cost = levers.programCost ?? 0;
  const baseline = calculatePayment(base.payment);

  const spendChange = utilizationSpend(base, levers, central);
  const risk = riskBenchmark(base, levers);
  const full: PaymentInput = {
    ...base.payment,
    expenditure: base.payment.expenditure + spendChange,
    benchmark: base.payment.benchmark + risk.change,
    quality: levers.quality ?? base.payment.quality,
  };
  const scenario = calculatePayment(full);
  const net = scenario.netSavings - cost;

  // Utilization, then quality, then risk: each step adds one lever to the ones before.
  const steps: ScenarioStep[] = [];
  let input = base.payment;
  let last = baseline.netSavings;
  const add = (lever: ScenarioStep["lever"], change: Partial<PaymentInput>) => {
    input = { ...input, ...change };
    const now = calculatePayment(input).netSavings;
    steps.push({ lever, change: now - last });
    last = now;
  };
  if (spendChange !== 0) add("utilization", { expenditure: full.expenditure });
  if (levers.quality) add("quality", { quality: full.quality });
  if (levers.riskScore) add("risk", { benchmark: full.benchmark });
  if (cost) steps.push({ lever: "program_cost", change: -cost });

  let low = net;
  let high = net;
  if (spendChange !== 0) {
    const random = mulberry32(20_251_203);
    const nets = Array.from({ length: options.draws ?? 2_000 }, () => {
      const draw: Draw = {
        offset: triangular(random(), offset.low, offset.base, offset.high),
        // An ED visit can't have negative cost, so the draw is floored at zero.
        ed: Math.max(0, options.ed.estimate + options.ed.se * normal(random)),
      };
      const expenditure = base.payment.expenditure + utilizationSpend(base, levers, draw);
      return calculatePayment({ ...full, expenditure }).netSavings - cost;
    }).sort((a, b) => a - b);
    low = nets[Math.floor(nets.length * 0.1)]!;
    high = nets[Math.floor(nets.length * 0.9)]!;
  }

  return {
    baseline,
    scenario,
    scenarioBenchmark: full.benchmark,
    spendChange,
    benchmarkChange: risk.change,
    riskCapped: risk.capped,
    net,
    change: net - baseline.netSavings,
    low,
    high,
    steps,
    observed: observedResponse(base, levers, full, cost, options.observed ?? []),
  };
}

const P10_TO_P90 = 1.2815515655446004;

function observedResponse(
  base: ScenarioBaseline,
  levers: Levers,
  full: PaymentInput,
  cost: number,
  models: GrossModel[],
): ObservedResult | null {
  const x = [
    (levers.admissions ?? 0) * base.admissions,
    (levers.snfStays ?? 0) * base.snfStays,
    (levers.edVisits ?? 0) * base.edNotAdmitted,
  ];
  if (models.length === 0 || x.every((v) => v === 0)) return null;
  // Net savings never fall as gross rises, so percentiles of gross map straight to net.
  const net = (perPersonYear: number) =>
    calculatePayment({
      ...full,
      expenditure: base.payment.expenditure - perPersonYear * base.personYears,
    }).netSavings - cost;
  const results = models.map((m) => {
    const mean = x.reduce((t, v, i) => t + v * m.coefficients[i]!, 0);
    const variance = x.reduce(
      (t, v, i) => t + x.reduce((u, w, j) => u + v * w * m.covariance[i]![j]!, 0),
      0,
    );
    const spread = P10_TO_P90 * Math.sqrt(Math.max(0, variance));
    return { net: net(mean), low: net(mean - spread), high: net(mean + spread) };
  });
  return {
    net: results[0]!.net,
    low: Math.min(...results.map((r) => r.low)),
    high: Math.max(...results.map((r) => r.high)),
  };
}

function utilizationSpend(base: ScenarioBaseline, levers: Levers, draw: Draw): number {
  // Avoided care partly returns as other care. Added care costs its full amount.
  const kept = (change: number) => (change < 0 ? change * (1 - draw.offset) : change);
  const inpatient = kept((levers.admissions ?? 0) * base.inpatientSpend);
  const snfFactor = (1 + (levers.snfStays ?? 0)) * (1 + (levers.snfLengthOfStay ?? 0)) - 1;
  const snf = kept(snfFactor * base.snfSpend);
  const ed = (levers.edVisits ?? 0) * base.edNotAdmitted * draw.ed;
  return (inpatient + snf + ed) * base.personYears;
}

function riskBenchmark(base: ScenarioBaseline, levers: Levers) {
  const change = levers.riskScore ?? 0;
  if (!change) return { change: 0, capped: false };
  const risk = base.risk!;
  const hccPy = Object.fromEntries(
    ENROLLMENT_TYPES.map((k) => [k, risk.hccPy[k] * (1 + change)]),
  ) as ByType;
  const before = applyRiskCap(risk);
  const after = applyRiskCap({ ...risk, hccPy });
  return {
    change: base.payment.benchmark * (after.aggregate / before.aggregate - 1),
    capped: after.capped,
  };
}

function validate(base: ScenarioBaseline, levers: Levers): void {
  const relative = {
    admissions: levers.admissions,
    snfStays: levers.snfStays,
    snfLengthOfStay: levers.snfLengthOfStay,
    edVisits: levers.edVisits,
    riskScore: levers.riskScore,
  };
  for (const [name, value] of Object.entries(relative)) {
    if (value !== undefined && !(value >= -1 && value <= 1)) {
      throw new RangeError(`${name} must be between -1 and 1`);
    }
  }
  if (levers.programCost !== undefined && !(levers.programCost >= 0)) {
    throw new RangeError("programCost must be >= 0");
  }
  if (levers.riskScore && !base.risk) {
    throw new RangeError("the risk lever needs published risk weights");
  }
}

function triangular(u: number, low: number, mode: number, high: number): number {
  if (high <= low) return mode;
  const split = (mode - low) / (high - low);
  return u < split
    ? low + Math.sqrt(u * (high - low) * (mode - low))
    : high - Math.sqrt((1 - u) * (high - low) * (high - mode));
}

function normal(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

/** Small seeded generator, so a scenario always shows the same range. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
