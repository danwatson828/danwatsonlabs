import { num } from "./care";
import type { MarketKey } from "./market";
import type { AcoYear } from "./types";

/**
 * Where an ACO uses more care than ACOs with patients and a market like its own, and what the gap
 * costs at its own prices. The expected rates come from docs/methods/aco-market.md, part 2, only
 * where they passed. A yardstick, never an adjustment: nothing here changes a published rate.
 */

/** Within this, a gap is called "about expected": the model is only held to 5% on any group (E3, E4). */
export const ABOUT = 0.05;

export type FocusKey = "admissions" | "snf_discharges" | "snf_length_of_stay" | "spend_outpatient";

export interface FocusLever {
  key: FocusKey;
  label: string;
  rate: number;
  expected: number;
  /** rate ÷ expected − 1 */
  gap: number;
  /** A year, at the ACO's own cost. Above zero: it spends that much more than expected. */
  dollars: number;
  verdict: "above" | "about" | "below";
  format: "rate" | "days" | "dollars";
  unit: string;
  /** How ACOs commonly work on it. Not a claim about what any of them achieves. */
  ways: string;
  /** How the dollars were reached, in words. */
  costing: string;
  field: string;
}

interface Spec {
  key: FocusKey;
  label: string;
  format: FocusLever["format"];
  unit: string;
  field: string;
  ways: string;
  rate: (r: AcoYear) => number | null;
  /** Dollars a year for the gap between the rate and `e`. */
  dollars: (r: AcoYear, rate: number, e: number) => number | null;
  costing: (r: AcoYear, rate: number) => string;
}

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

const SPECS: Spec[] = [
  {
    key: "admissions",
    label: "Hospital stays",
    format: "rate",
    unit: "per 1,000",
    field: "ADM, CapAnn_INP_All",
    ways: "Calls and visits in the days after discharge, closer management of chronic conditions, and catching problems early at home.",
    rate: (r) => num(r.admissions),
    dollars: (r, rate, e) => {
      const spend = num(r.spend_inpatient);
      return spend === null ? null : (((rate - e) / 1000) * r.person_years * spend * 1000) / rate;
    },
    costing: (r, rate) =>
      `at its own ${money((num(r.spend_inpatient)! * 1000) / rate)} a hospital stay`,
  },
  {
    key: "snf_discharges",
    label: "Nursing-facility stays",
    format: "rate",
    unit: "per 1,000",
    field: "P_SNF_ADM, CapAnn_SNF",
    ways: "Sending people home with home health when that's safe, instead of to a nursing facility.",
    rate: (r) => num(r.snf_discharges),
    dollars: (r, rate, e) => {
      const spend = num(r.spend_snf);
      return spend === null ? null : (((rate - e) / 1000) * r.person_years * spend * 1000) / rate;
    },
    costing: (r, rate) =>
      `at its own ${money((num(r.spend_snf)! * 1000) / rate)} a nursing-facility stay`,
  },
  {
    key: "snf_length_of_stay",
    label: "Days per nursing-facility stay",
    format: "days",
    unit: "days",
    field: "SNF_LOS, CapAnn_SNF",
    ways: "Working with fewer nursing facilities that agree to discharge goals, with clinicians who see patients there.",
    rate: (r) => num(r.snf_length_of_stay),
    // Spending scales with days at a fixed number of stays: the extra days' share of it.
    dollars: (r, rate, e) => {
      const spend = num(r.spend_snf);
      return spend === null ? null : ((rate - e) / rate) * spend * r.person_years;
    },
    costing: (r, rate) => {
      const stays = num(r.snf_discharges);
      const perDay = stays ? (num(r.spend_snf)! * 1000) / (stays * rate) : null;
      return perDay ? `at its own ${money(perDay)} a nursing-facility day` : "at its own cost";
    },
  },
  {
    key: "spend_outpatient",
    label: "Hospital outpatient spending",
    format: "dollars",
    unit: "a person",
    field: "CapAnn_OPD",
    ways: "Steering scans, procedures and infusions that don't need a hospital to doctors' offices and freestanding centers.",
    rate: (r) => num(r.spend_outpatient),
    dollars: (r, rate, e) => (rate - e) * r.person_years,
    costing: (r) => `across its ${Math.round(r.person_years).toLocaleString("en-US")} person-years`,
  },
];

export function focusLevers(
  r: AcoYear,
  expected: Partial<Record<MarketKey, number>>,
): FocusLever[] {
  const out: FocusLever[] = [];
  for (const s of SPECS) {
    const e = expected[s.key];
    const rate = s.rate(r);
    if (e === undefined || !(e > 0) || rate === null || !(rate > 0)) continue;
    const dollars = s.dollars(r, rate, e);
    if (dollars === null || !Number.isFinite(dollars)) continue;
    const gap = rate / e - 1;
    out.push({
      key: s.key,
      label: s.label,
      rate,
      expected: e,
      gap,
      dollars,
      verdict: Math.abs(gap) <= ABOUT ? "about" : gap > 0 ? "above" : "below",
      format: s.format,
      unit: s.unit,
      ways: s.ways,
      costing: s.costing(r, rate),
      field: s.field,
    });
  }
  return out.sort((a, b) => b.dollars - a.dollars);
}

const pct = (g: number) => `${Math.round(Math.abs(g) * 100)}%`;
const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1);

/** The takeaway, first: its biggest gap from its market's expectation, and its clearest strength. */
export function focusHeadline(levers: FocusLever[], dollars: (n: number) => string): string {
  const above = levers.filter((l) => l.verdict === "above");
  const below = levers.filter((l) => l.verdict === "below").sort((a, b) => a.gap - b.gap);
  const lead = "Against ACOs with patients and a market like its own";
  const best = below[0];
  const strength = best
    ? `${best.label} ${best.key === "spend_outpatient" ? "is" : "are"} ${pct(best.gap)} below what its market predicts.`
    : "";
  const top = above[0];
  if (top) {
    const cost = `about ${dollars(top.dollars)} a year at its own cost`;
    const head = `${lead}, its biggest gap is ${lower(top.label)}: ${pct(top.gap)} above expected, ${cost}.`;
    return strength ? `${head} ${strength}` : head;
  }
  if (below.length) {
    const list = below.map((l) => `${lower(l.label)} ${pct(l.gap)} below`).join(", ");
    return `${lead}, it uses less: ${list}.`;
  }
  return `${lead}, it sits about where they do on every measure that could be tested.`;
}
