import {
  calculatePayment,
  ENROLLMENT_TYPES,
  type ByType,
  type GrossModel,
  type PaymentInput,
  type RiskProfile,
  riskRule,
  type ScenarioBaseline,
} from "@dwl/mssp-rules";
import type { AcoYear } from "./types";

/** Maps a dataset row to the payment engine's input. */
export function paymentInput(r: AcoYear): PaymentInput {
  const input: PaymentInput = {
    performanceYear: r.performance_year,
    track: r.track,
    benchmark: r.benchmark_total,
    expenditure: r.expenditure_total,
    minimumSavingsRate: r.minimum_savings_rate,
    quality: {
      standard: r.met_quality_standard
        ? "met"
        : r.met_alternative_standard
          ? "alternative"
          : "not_met",
      score: r.quality_score,
    },
    assignedBeneficiaries: r.assigned_beneficiaries,
    lowRevenue: r.revenue_category === "low",
    agreementStart: r.current_start_date,
    guardrail: r.guardrail === true,
  };
  // CMS publishes disaster relief in dollars; the engine takes it as a share of the loss.
  const before = calculatePayment(input);
  const relief = Math.abs(r.disaster_adjustment ?? 0);
  if (before.outcome === "owed" && relief > 0) {
    input.disasterShare = Math.min(1, relief / -before.netSavings);
  }
  return input;
}

/**
 * Undefined unless every input to the ACO's risk cap is published. The cap itself needs only the
 * HCC scores (plus demographic scores from 2024 agreements), but turning it into dollars needs
 * CMS's weights by enrollment type, first published for PY2024.
 */
export function riskProfile(r: AcoYear): RiskProfile | undefined {
  const rule = riskRule(r.current_start_date);
  if (!rule || r.performance_year < 2024) return undefined;
  const read = (prefix: string, suffix = ""): ByType | undefined => {
    const entries = ENROLLMENT_TYPES.map((k) => [k, r[`${prefix}_${k}${suffix}`]] as const);
    return entries.every(([, v]) => typeof v === "number" && v > 0)
      ? (Object.fromEntries(entries) as ByType)
      : undefined;
  };
  const hccBy3 = read("hcc", "_by3");
  const hccPy = read("hcc", "_py");
  const weights = read("risk_weight");
  if (!hccBy3 || !hccPy || !weights) return undefined;
  if (rule === "pathways") return { rule, hccBy3, hccPy, weights };
  const demogBy3 = read("demog", "_by3");
  const demogPy = read("demog", "_py");
  if (!demogBy3 || !demogPy) return undefined;
  return { rule, hccBy3, hccPy, demogBy3, demogPy, weights };
}

export function scenarioBaseline(r: AcoYear): ScenarioBaseline {
  return {
    payment: paymentInput(r),
    personYears: r.person_years,
    admissions: r.admissions,
    snfStays: r.snf_discharges,
    edNotAdmitted: r.ed_visits - r.ed_visits_admitted,
    inpatientSpend: r.spend_inpatient,
    snfSpend: r.spend_snf,
    risk: riskProfile(r),
  };
}

/** Within 0.5% or $100, the tolerance the engine's own tests use. */
export function engineMatches(published: number, engine: number): boolean {
  return Math.abs(engine - published) <= Math.max(100, 0.005 * Math.abs(published));
}

/** Keeps the three drivers the scenario levers cover; the model also has primary care visits last. */
export function grossModel(fit: {
  coefficients: Record<"admissions" | "snf_discharges" | "ed_not_admitted", { estimate: number }>;
  covariance: number[][];
}): GrossModel {
  const c = fit.coefficients;
  return {
    coefficients: [c.admissions.estimate, c.snf_discharges.estimate, c.ed_not_admitted.estimate],
    covariance: fit.covariance.slice(0, 3).map((row) => row.slice(0, 3)),
  };
}
