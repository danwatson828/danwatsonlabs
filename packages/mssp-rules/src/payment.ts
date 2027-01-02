import type { BindingRule, PaymentInput, PaymentResult, Track } from "./types";

interface TrackRules {
  maxSharing: number;
  /** Payment limit as a share of updated benchmark. */
  paymentLimit: number;
  losses: null | {
    /** null: ENHANCED, where the rate depends on quality. */
    rate: number | null;
    benchmarkLimit: number;
    revenueLimit: number | null;
  };
}

// 42 CFR 425.605(d)(1)(i)–(v) and 425.610(d)–(g). BASIC E percentages come from
// 42 CFR 414.1415(c)(3)(i): 8% of revenue, and 3% of expected expenditures plus 1 point.
const RULES: Record<Track, TrackRules> = {
  BASIC_A: { maxSharing: 0.4, paymentLimit: 0.1, losses: null },
  BASIC_B: { maxSharing: 0.4, paymentLimit: 0.1, losses: null },
  BASIC_C: basicLosses(0.01, 0.02),
  BASIC_D: basicLosses(0.02, 0.04),
  BASIC_E: basicLosses(0.04, 0.08),
  ENHANCED: {
    maxSharing: 0.75,
    paymentLimit: 0.2,
    losses: { rate: null, benchmarkLimit: 0.15, revenueLimit: null },
  },
};

function basicLosses(benchmarkLimit: number, revenueLimit: number): TrackRules {
  return {
    maxSharing: 0.5,
    paymentLimit: 0.1,
    losses: { rate: 0.3, benchmarkLimit, revenueLimit },
  };
}

/** Spec v14 section 4.3, step 8. */
const SEQUESTRATION = 0.02;
/** Absorbs floating-point error in threshold comparisons, dollars. */
const CENT = 0.01;

/** One ACO's payment for one year: spec v14 section 4.3, steps 4–10(a). */
export function calculatePayment(input: PaymentInput): PaymentResult {
  validate(input);
  const gross = input.benchmark - input.expenditure;
  if (gross > 0) {
    // 425.652(b)(5): the guardrail can shrink a loss, but never creates shareable savings.
    return input.guardrail ? nothing(gross, "guardrail_no_savings") : savings(input, gross);
  }
  if (gross < 0) return losses(input, gross);
  return nothing(gross, "no_gap");
}

/** Level E's share is 60% in agreements from January 1, 2027: CMS-1848-F, November 2026. */
function maxSharing({ track, agreementStart }: PaymentInput): number {
  return track === "BASIC_E" && agreementStart >= "2027-01-01" ? 0.6 : RULES[track].maxSharing;
}

function savings(input: PaymentInput, gross: number): PaymentResult {
  const rules = RULES[input.track];
  const { standard, score } = input.quality;
  const metMsr = gross >= input.minimumSavingsRate * input.benchmark - CENT;
  if (!metMsr && !qualifiesForReducedSharing(input)) {
    return nothing(gross, "below_minimum_savings_rate");
  }
  if (standard === "not_met") return nothing(gross, "quality_not_met");

  const rate =
    maxSharing(input) * (standard === "alternative" ? score / 100 : 1) * (metMsr ? 1 : 0.5);
  const shared = gross * rate;
  const sequestration = shared * SEQUESTRATION;
  const before = shared - sequestration;
  const netSavings = Math.min(before, rules.paymentLimit * input.benchmark);
  return {
    outcome: "earned",
    rule: netSavings < before ? "payment_limit" : "sharing_rate",
    gross,
    rate,
    reducedSharing: !metMsr,
    shared,
    sequestration,
    limited: before - netSavings,
    disasterRelief: 0,
    netSavings,
    medicareNet: gross - netSavings,
    lossLimitBasis: null,
  };
}

/** 42 CFR 425.605(h)(1). */
function qualifiesForReducedSharing(input: PaymentInput): boolean {
  return (
    input.track !== "ENHANCED" &&
    input.performanceYear >= 2024 &&
    input.agreementStart >= "2024-01-01" &&
    input.lowRevenue &&
    input.assignedBeneficiaries >= 5_000
  );
}

function losses(input: PaymentInput, gross: number): PaymentResult {
  const rules = RULES[input.track].losses;
  if (!rules) return nothing(gross, "one_sided_no_losses");
  if (-gross < input.minimumSavingsRate * input.benchmark - CENT) {
    return nothing(gross, "within_minimum_loss_rate");
  }

  const rate = rules.rate ?? enhancedLossRate(input);
  const shared = -gross * rate;
  const benchmarkLimit = rules.benchmarkLimit * input.benchmark;
  const needsRevenue = rules.revenueLimit !== null;
  const hasRevenue = input.participantRevenue !== undefined;
  const limit =
    rules.revenueLimit !== null && input.participantRevenue !== undefined
      ? Math.min(benchmarkLimit, rules.revenueLimit * input.participantRevenue)
      : benchmarkLimit;
  const capped = Math.min(shared, limit);
  // 425.605(f) and 425.610(i): relief comes after the loss limit.
  const disasterRelief = capped * (input.disasterShare ?? 0);
  const netSavings = -(capped - disasterRelief);
  return {
    outcome: netSavings < 0 ? "owed" : "none",
    rule: capped < shared ? "loss_limit" : "loss_rate",
    gross,
    rate,
    reducedSharing: false,
    shared: -shared,
    sequestration: 0,
    limited: shared - capped,
    disasterRelief,
    netSavings,
    medicareNet: gross - netSavings,
    lossLimitBasis: needsRevenue && !hasRevenue ? "benchmark_only" : "complete",
  };
}

/** 42 CFR 425.610(f)(2)–(4). */
function enhancedLossRate({ quality }: PaymentInput): number {
  if (quality.standard === "not_met") return 0.75;
  return Math.min(0.75, Math.max(0.4, 1 - 0.75 * (quality.score / 100)));
}

function nothing(gross: number, rule: BindingRule): PaymentResult {
  return {
    outcome: "none",
    rule,
    gross,
    rate: 0,
    reducedSharing: false,
    shared: 0,
    sequestration: 0,
    limited: 0,
    disasterRelief: 0,
    netSavings: 0,
    medicareNet: gross,
    lossLimitBasis: null,
  };
}

function validate(input: PaymentInput): void {
  const { benchmark, expenditure, minimumSavingsRate, quality, disasterShare = 0 } = input;
  if (!(benchmark > 0 && Number.isFinite(benchmark))) throw new RangeError("benchmark must be > 0");
  if (!(expenditure >= 0 && Number.isFinite(expenditure))) {
    throw new RangeError("expenditure must be >= 0");
  }
  if (!(minimumSavingsRate >= 0 && minimumSavingsRate < 1)) {
    throw new RangeError("minimumSavingsRate must be a fraction");
  }
  if (!(quality.score >= 0 && quality.score <= 100)) {
    throw new RangeError("quality.score must be 0–100");
  }
  if (!(disasterShare >= 0 && disasterShare <= 1)) {
    throw new RangeError("disasterShare must be a fraction");
  }
  const revenue = input.participantRevenue;
  if (revenue !== undefined && !(revenue >= 0)) {
    throw new RangeError("participantRevenue must be >= 0");
  }
  if (quality.standard === "alternative" && input.performanceYear < 2023) {
    throw new RangeError("the alternative quality standard starts in PY2023");
  }
}
