export type Track = "BASIC_A" | "BASIC_B" | "BASIC_C" | "BASIC_D" | "BASIC_E" | "ENHANCED";

/** Quality outcome under 42 CFR 425.512. The alternative standard exists from PY2023. */
export type QualityStandard = "met" | "alternative" | "not_met";

export interface PaymentInput {
  performanceYear: 2022 | 2023 | 2024 | 2025 | 2026 | 2027 | 2028;
  track: Track;
  /** Total updated benchmark, dollars. */
  benchmark: number;
  /** Total performance-year expenditures, dollars. */
  expenditure: number;
  /** Fraction, e.g. 0.02. A two-sided ACO's minimum loss rate is its negative. */
  minimumSavingsRate: number;
  quality: { standard: QualityStandard; /** 0–100 */ score: number };
  assignedBeneficiaries: number;
  lowRevenue: boolean;
  /** ISO date the agreement period began. Rules changed for those from 2024 and from 2027. */
  agreementStart: string;
  /** ACO participants' Parts A and B FFS revenue. CMS doesn't publish it; see `lossLimitBasis`. */
  participantRevenue?: number;
  /**
   * CMS replaced the three-way benchmark update with the two-way one because the ACO had losses
   * (`SL_Guardrail`). `benchmark` is then the two-way one, and a gain under it isn't shared.
   */
  guardrail?: boolean;
  /** Share of the loss forgiven for extreme and uncontrollable circumstances: months share × beneficiary share. */
  disasterShare?: number;
}

export type Outcome = "earned" | "owed" | "none";

/** The rule that determined the result. */
export type BindingRule =
  | "sharing_rate"
  | "payment_limit"
  | "loss_rate"
  | "loss_limit"
  | "below_minimum_savings_rate"
  | "within_minimum_loss_rate"
  | "quality_not_met"
  | "guardrail_no_savings"
  | "one_sided_no_losses"
  | "no_gap";

export interface PaymentResult {
  outcome: Outcome;
  rule: BindingRule;
  /** Benchmark minus expenditure, before any rule. */
  gross: number;
  /** Sharing or loss rate applied, 0 when nothing is shared. */
  rate: number;
  /** True when an ACO below its MSR shares at half rate, 425.605(h). */
  reducedSharing: boolean;
  /** After the rate, before sequestration and limits. Negative for losses. */
  shared: number;
  /** Dollars removed by sequestration (savings only). */
  sequestration: number;
  /** Dollars removed by the payment or loss limit. */
  limited: number;
  /** Loss dollars forgiven for extreme and uncontrollable circumstances. */
  disasterRelief: number;
  /** The ACO's payment; negative when it owes. */
  netSavings: number;
  /** Medicare's side: gross minus netSavings. */
  medicareNet: number;
  /**
   * For BASIC C–E losses, "benchmark_only" means participant revenue was not given, so the real
   * limit may be lower and the true loss smaller.
   */
  lossLimitBasis: "complete" | "benchmark_only" | null;
}
