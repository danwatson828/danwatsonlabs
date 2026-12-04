import type { Track } from "@dwl/mssp-rules";

export const YEARS = [2025, 2024, 2023, 2022] as const;
export type Year = (typeof YEARS)[number];

/** One ACO and performance year, PY2022–25. Field names follow data/aco. */
export interface AcoYear {
  aco_id: string;
  aco_name: string;
  performance_year: Year;
  period: string;
  track: Track;
  risk_model: "one_sided" | "two_sided";
  revenue_category: "low" | "high";
  current_start_date: string;
  service_area_states: string[] | null;
  assigned_beneficiaries: number;
  person_years: number;
  minimum_savings_rate: number;
  benchmark_minus_expenditure: number;
  benchmark_total: number;
  expenditure_total: number;
  savings_rate: number;
  generated_savings_loss: number;
  earned_savings_loss: number;
  earned_savings_loss_flex?: number | null;
  disaster_adjustment: number | null;
  quality_score: number;
  met_quality_standard: boolean;
  met_alternative_standard?: boolean | null;
  guardrail?: boolean | null;
  mid_year_termination: boolean;
  final_sharing_rate: number | null;
  final_loss_rate?: number | null;
  admissions: number;
  snf_discharges: number;
  snf_length_of_stay: number | null;
  ed_visits: number;
  ed_visits_admitted: number;
  primary_care_visits: number;
  spend_inpatient: number;
  spend_snf: number;
  spend_outpatient: number;
  spend_part_b: number;
  source_file: string;
  [riskField: string]: unknown;
}

/** What the list needs, and nothing else, to keep the page small. */
export type ListRow = Pick<
  AcoYear,
  | "aco_id"
  | "aco_name"
  | "track"
  | "risk_model"
  | "revenue_category"
  | "service_area_states"
  | "assigned_beneficiaries"
  | "savings_rate"
  | "benchmark_minus_expenditure"
  | "earned_savings_loss"
  | "quality_score"
  | "met_quality_standard"
> & {
  /** Net savings if it reached its peers' top quarter on use. Null with no fair match. */
  upside: number | null;
  /** The same if gross savings moved as they have across ACOs. */
  upside_observed: number | null;
  /** The lever with the most in it. */
  upside_lever: string | null;
  /** Its savings rate in each period of `rateHistory(year).periods`, null where it didn't report. */
  rates: (number | null)[];
};
