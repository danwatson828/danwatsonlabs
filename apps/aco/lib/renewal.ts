import {
  newAgreementShift,
  priceAgreement,
  type AgreementAco,
  type AgreementPrice,
  type AgreementTerms,
  type Track,
} from "@dwl/mssp-rules";
import { paymentInput } from "./baseline";
import type { AcoYear } from "./types";

/**
 * What an ACO could sign next and what each choice would pay: docs/methods/aco-renewal.md. Safe in
 * the browser. The spread of savings rates is fitted in pipelines/aco/renewal.py and every payment
 * comes from @dwl/mssp-rules.
 */

interface Fitted {
  slope: number;
  intercept: number;
  variance: number[];
  floor: number;
  shape: number[];
  pairs: number;
}
export interface RenewalFile {
  models: Record<string, Fitted>;
  spending_per_person: number;
}

export type OptionKey = "stay" | "level_e" | "enhanced";

/** One choice before the reader's own numbers. Small enough to send to the browser. */
export interface RenewalOption {
  key: OptionKey;
  track: Track;
  agreementStart: string;
  /** Set when the contract fixes it; otherwise the ACO picks. */
  minimumSavingsRate: number | null;
  /** Savings rates, each as likely as the others. */
  rates: number[];
  /** Rough change in the target from the 2027 adjustment rules, as a share of it. */
  shift: number;
}

export interface Renewal {
  /** The year priced. */
  year: 2027 | 2028;
  /** Last day of the agreement it reported under. */
  ends: string;
  over: boolean;
  aco: AgreementAco;
  /** Its minimum rate today, if it chose one. */
  currentMinimum: number;
  options: RenewalOption[];
  /** Why a choice is missing, if one is. */
  why: string | null;
}

const LAST_YEAR = 2025;
const ONE_SIDED: Track[] = ["BASIC_A", "BASIC_B"];
const PICKS = [0, 0.005, 0.01, 0.015, 0.02];
/** 42 CFR 425.656(e): the weight on spending less than its region, by agreement period. */
const regionalWeight = (period: number) => (period <= 1 ? 0.35 : 0.5);

export function savingsRates(m: Fitted, rate: number, people: number): number[] {
  const spread = Math.sqrt(Math.max(m.floor, m.variance[0]! + m.variance[1]! / people));
  return m.shape.map((s) => m.intercept + m.slope * rate + spread * s);
}

/** Null when it has no full 2025 results to start from. `past` is every year it reported. */
export function renewalOf(past: AcoYear[], file: RenewalFile): Renewal | null {
  const now = past.find((r) => r.performance_year === LAST_YEAR);
  if (!now || now.mid_year_termination) return null;
  // Agreements since July 2019 run five years (42 CFR 425.200(b)).
  const lastYear = Number(now.current_start_date.slice(0, 4)) + 4;
  const year = lastYear < 2027 ? 2027 : 2028;
  const input = paymentInput(now);
  const rates = (kind: "same" | "new") =>
    savingsRates(
      file.models[`${kind}_${year - LAST_YEAR}`]!,
      now.savings_rate,
      now.assigned_beneficiaries,
    );

  const regional = Number(now.regional_adjustment ?? 0);
  const recent = [0, 1, 2].map((k) => past.find((r) => r.performance_year === LAST_YEAR - k));
  const averageSavings =
    recent.reduce((a, r) => a + (r ? r.benchmark_minus_expenditure / r.person_years : 0), 0) / 3;
  const shift = (track: "BASIC_E" | "ENHANCED") =>
    newAgreementShift({
      track,
      regionalGap: regional / regionalWeight(Number(now.agreement_period ?? 2)),
      averageSavings,
      cap: 0.05 * file.spending_per_person,
    }) / Number(now.benchmark_historical);

  const small = now.assigned_beneficiaries < 5_000;
  const fresh = { agreementStart: `${year}-01-01`, minimumSavingsRate: null, rates: rates("new") };
  const options: RenewalOption[] = [];
  if (lastYear >= year)
    options.push({
      key: "stay",
      track: now.track,
      agreementStart: now.current_start_date,
      minimumSavingsRate: now.minimum_savings_rate,
      rates: rates("same"),
      shift: 0,
    });
  options.push({ key: "level_e", track: "BASIC_E", ...fresh, shift: shift("BASIC_E") });
  if (!small)
    options.push({ key: "enhanced", track: "ENHANCED", ...fresh, shift: shift("ENHANCED") });

  return {
    year,
    ends: `December 31, ${lastYear}`,
    over: lastYear < 2027,
    aco: {
      performanceYear: year,
      benchmark: input.benchmark,
      quality: input.quality,
      assignedBeneficiaries: input.assignedBeneficiaries,
      lowRevenue: input.lowRevenue,
    },
    currentMinimum:
      !ONE_SIDED.includes(now.track) && PICKS.includes(now.minimum_savings_rate)
        ? now.minimum_savings_rate
        : 0,
    options,
    why: small
      ? "ENHANCED isn't shown because an ACO with fewer than 5,000 people can only sign BASIC."
      : null,
  };
}

export interface Own {
  minimumSavingsRate: number;
  participantRevenue?: number;
  programCost: number;
}

export interface Priced extends AgreementPrice {
  option: RenewalOption;
  /** Rough yearly change from the 2027 adjustment rules, not included in `expected`. */
  adjustment: number;
}

export function priceOptions(r: Renewal, own: Own): Priced[] {
  const aco = { ...r.aco, participantRevenue: own.participantRevenue };
  return r.options.map((option) => {
    const terms: AgreementTerms = {
      track: option.track,
      agreementStart: option.agreementStart,
      minimumSavingsRate: option.minimumSavingsRate ?? own.minimumSavingsRate,
    };
    const price = (targetShift: number) =>
      priceAgreement(aco, terms, option.rates, { targetShift, programCost: own.programCost });
    const main = price(0);
    return { ...main, option, adjustment: price(option.shift).expected - main.expected };
  });
}

/** Share of years `a` pays more than `b`. Only for choices that share the same years. */
export const beats = (a: Priced, b: Priced) =>
  a.years.filter((y, i) => y > b.years[i]!).length / a.years.length;
