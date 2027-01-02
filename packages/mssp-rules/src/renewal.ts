import { calculatePayment } from "./payment";
import type { PaymentInput, Track } from "./types";

/**
 * What an agreement would pay across a spread of equally likely years. The spread comes from
 * data/aco/renewal.json; every payment rule is calculatePayment. docs/methods/aco-renewal.md.
 */

export type AgreementAco = Pick<
  PaymentInput,
  | "performanceYear"
  | "benchmark"
  | "quality"
  | "assignedBeneficiaries"
  | "lowRevenue"
  | "participantRevenue"
>;
export type AgreementTerms = Pick<PaymentInput, "track" | "agreementStart" | "minimumSavingsRate">;

export interface AgreementPrice {
  /** Average yearly payment; negative when it would owe. */
  expected: number;
  /** One year in ten is this bad or worse. */
  low: number;
  /** One year in ten is this good or better. */
  high: number;
  /** Share of years it owes Medicare. */
  owes: number;
  /** The most the contract could ever make it pay back in a year. */
  mostOwed: number;
  /** Each year's payment, in the order of the rates given. */
  years: number[];
}

export function priceAgreement(
  aco: AgreementAco,
  terms: AgreementTerms,
  /** Savings rates, each as likely as the others. */
  rates: readonly number[],
  {
    targetShift = 0,
    programCost = 0,
  }: {
    /** Change in the target, as a share of it. */ targetShift?: number;
    programCost?: number;
  } = {},
): AgreementPrice {
  if (rates.length === 0) throw new RangeError("needs at least one year");
  const benchmark = aco.benchmark * (1 + targetShift);
  const net = (expenditure: number) =>
    calculatePayment({ ...aco, ...terms, benchmark, expenditure }).netSavings;
  const paid = rates.map((r) => net(Math.max(0, aco.benchmark * (1 - r))));
  const years = paid.map((n) => n - programCost);
  const sorted = [...years].sort((a, b) => a - b);
  const tenth = Math.ceil(sorted.length / 10) - 1;
  return {
    expected: years.reduce((a, b) => a + b, 0) / years.length,
    low: sorted[tenth]!,
    high: sorted[sorted.length - 1 - tenth]!,
    owes: paid.filter((n) => n < 0).length / paid.length,
    // Spending at double the target is past every loss cap. `+ 0` drops negative zero.
    mostOwed: -net(benchmark * 2) + 0,
    years,
  };
}

/**
 * Dollars per person a new agreement's target moves because of the 2027 rules. CMS applies the
 * larger of the regional and prior savings adjustments (42 CFR 425.658(d)). From January 1, 2027 the
 * prior savings share is 75% of average savings, not 50%, and an ENHANCED ACO's credit for
 * spending less than its region is 35% of the gap, not 50% (CMS-1848-F).
 */
export function newAgreementShift(p: {
  track: Extract<Track, "BASIC_E" | "ENHANCED">;
  /** Dollars per person it spends below its region; negative if above. */
  regionalGap: number;
  /** Average yearly savings per person over the three years before. */
  averageSavings: number;
  /** 5% of national spending per person, the most either can add. */
  cap: number;
}): number {
  const larger = (regional: number, prior: number) =>
    Math.min(p.cap, Math.max(0, regional * p.regionalGap, prior * p.averageSavings));
  return larger(p.track === "ENHANCED" ? 0.35 : 0.5, 0.75) - larger(0.5, 0.5);
}
