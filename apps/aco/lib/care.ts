import { percentileRank, quantile } from "@dwl/mssp-rules";
import type { AcoYear } from "./types";

/**
 * Care use, spending by setting, the people served and the clinician network, as CMS publishes
 * them in the PY Financial and Quality Results files. Names and meanings follow the PY2024 data
 * dictionary (UPDATE-DD-Medicare_SSP-PY_Financial_and_Quality_Results_2024_Rerun_20250925.pdf):
 * rates are per 1,000 person-years, dollars are per person-year, counts are from the ACO's
 * certified participant list. Nothing here is adjusted, ranked into a score, or priced.
 */

export type CareGroup = "hospital" | "er" | "post" | "primary" | "imaging";
export type CareFormat = "rate" | "share" | "dollars" | "days" | "percent" | "per100";

/** Figures that come from the quality file, not the results file. */
export interface QualityExtra {
  /** Measure_479, risk-adjusted 30-day readmissions, percent. */
  readmissions: number | null;
  /** Measure_484, unplanned admissions for people with several chronic conditions, per 100. */
  uamcc: number | null;
}

export interface CareMetric {
  key: string;
  label: string;
  unit: string;
  group: CareGroup;
  /** Null: neither direction is better, so a standing is shown but never judged. */
  better: "higher" | "lower" | null;
  format: CareFormat;
  /** The CMS column, or the sum it is built from. */
  field: string;
  of: (r: AcoYear, q: QualityExtra) => number | null;
  /** A warning CMS publishes for this ACO's figure, if any. */
  caveat?: (r: AcoYear) => string | null;
}

export const GROUPS: { key: CareGroup; title: string; intro: string }[] = [
  {
    key: "hospital",
    title: "Hospital stays",
    intro: "Discharges per 1,000 people a year, and how often people came back within 30 days.",
  },
  {
    key: "er",
    title: "The emergency room",
    intro:
      "Visits per 1,000 people a year. A visit that ends in a hospital stay is counted in both rows.",
  },
  {
    key: "post",
    title: "After the hospital",
    intro: "Nursing-facility stays, how long they last and what they cost.",
  },
  {
    key: "primary",
    title: "Primary care",
    intro:
      "Primary care services per 1,000 people a year, split by who gave them. The four kinds add up to the total.",
  },
  {
    key: "imaging",
    title: "Imaging",
    intro: "Scans per 1,000 people a year. More isn't better or worse on its own.",
  },
];

export const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const field = (name: string) => (r: AcoYear) => num(r[name]);
const ratio = (top: (r: AcoYear) => number | null, bottom: (r: AcoYear) => number | null) => {
  return (r: AcoYear) => {
    const a = top(r);
    const b = bottom(r);
    return a === null || b === null || b === 0 ? null : a / b;
  };
};
const edSentHome = (r: AcoYear) => {
  const all = num(r.ed_visits);
  const admitted = num(r.ed_visits_admitted);
  return all === null || admitted === null ? null : all - admitted;
};

/** Enhanced and BASIC E ACOs are mostly qualifying APM participants, whom Measure_484 leaves out. */
const UAMCC_CAVEAT = (r: AcoYear) =>
  r.track === "ENHANCED" || r.track === "BASIC_E"
    ? "CMS warns this rate may not represent ENHANCED and BASIC E ACOs: most of their clinicians are left out of it."
    : null;

const PER_1000 = "per 1,000 people a year";

export const CARE_METRICS: CareMetric[] = [
  {
    key: "admissions",
    label: "All hospital stays",
    unit: PER_1000,
    group: "hospital",
    better: "lower",
    format: "rate",
    field: "ADM",
    of: field("admissions"),
  },
  {
    key: "admissions_short_term",
    label: "Acute care hospital stays",
    unit: PER_1000,
    group: "hospital",
    better: "lower",
    format: "rate",
    field: "ADM_S_Trm",
    of: field("admissions_short_term"),
  },
  {
    key: "readmissions",
    label: "Back in the hospital within 30 days",
    unit: "% of stays, adjusted for risk by CMS",
    group: "hospital",
    better: "lower",
    format: "percent",
    field: "Measure_479",
    of: (_, q) => q.readmissions,
  },
  {
    key: "uamcc",
    label: "Unplanned stays, people with several chronic conditions",
    unit: "per 100 people a year, adjusted for risk by CMS",
    group: "hospital",
    better: "lower",
    format: "per100",
    field: "Measure_484",
    of: (_, q) => q.uamcc,
    caveat: UAMCC_CAVEAT,
  },
  {
    key: "admissions_rehab",
    label: "Rehab hospital stays",
    unit: PER_1000,
    group: "hospital",
    better: null,
    format: "rate",
    field: "ADM_Rehab",
    of: field("admissions_rehab"),
  },
  {
    key: "admissions_psych",
    label: "Psychiatric hospital stays",
    unit: PER_1000,
    group: "hospital",
    better: null,
    format: "rate",
    field: "ADM_Psych",
    of: field("admissions_psych"),
  },
  {
    key: "ed_visits",
    label: "All ER visits",
    unit: PER_1000,
    group: "er",
    better: "lower",
    format: "rate",
    field: "P_EDV_Vis",
    of: field("ed_visits"),
  },
  {
    key: "ed_not_admitted",
    label: "ER visits sent home",
    unit: PER_1000,
    group: "er",
    better: "lower",
    format: "rate",
    field: "P_EDV_Vis − P_EDV_Vis_HOSP",
    of: edSentHome,
  },
  {
    key: "ed_visits_admitted",
    label: "ER visits that end in a hospital stay",
    unit: PER_1000,
    group: "er",
    better: "lower",
    format: "rate",
    field: "P_EDV_Vis_HOSP",
    of: field("ed_visits_admitted"),
  },
  {
    key: "ed_admit_share",
    label: "Share of ER visits that end in a stay",
    unit: "of ER visits",
    group: "er",
    better: null,
    format: "share",
    field: "P_EDV_Vis_HOSP ÷ P_EDV_Vis",
    of: ratio(field("ed_visits_admitted"), field("ed_visits")),
  },
  {
    key: "stays_from_er",
    label: "Hospital stays that start in the ER",
    unit: "of hospital stays",
    group: "er",
    better: null,
    format: "share",
    field: "P_EDV_Vis_HOSP ÷ ADM",
    of: ratio(field("ed_visits_admitted"), field("admissions")),
  },
  {
    key: "snf_discharges",
    label: "Nursing-facility stays",
    unit: PER_1000,
    group: "post",
    better: "lower",
    format: "rate",
    field: "P_SNF_ADM",
    of: field("snf_discharges"),
  },
  {
    key: "snf_per_stay",
    label: "Nursing-facility stays per 100 hospital stays",
    unit: "per 100 hospital stays",
    group: "post",
    better: "lower",
    format: "per100",
    field: "P_SNF_ADM ÷ ADM",
    of: (r) => {
      const v = ratio(field("snf_discharges"), field("admissions"))(r);
      return v === null ? null : v * 100;
    },
  },
  {
    key: "snf_length_of_stay",
    label: "Days per nursing-facility stay",
    unit: "days",
    group: "post",
    better: "lower",
    format: "days",
    field: "SNF_LOS",
    of: field("snf_length_of_stay"),
  },
  {
    key: "snf_payment_per_stay",
    label: "Medicare paid per nursing-facility stay",
    unit: "per stay",
    group: "post",
    better: "lower",
    format: "dollars",
    field: "SNF_PayperStay",
    of: field("snf_payment_per_stay"),
  },
  {
    key: "primary_care_services",
    label: "Primary care, any clinician",
    unit: PER_1000,
    group: "primary",
    better: null,
    format: "rate",
    field: "P_EM_Total",
    of: field("primary_care_services"),
  },
  {
    key: "primary_care_visits",
    label: "From a primary care doctor",
    unit: PER_1000,
    group: "primary",
    better: null,
    format: "rate",
    field: "P_EM_PCP_Vis",
    of: field("primary_care_visits"),
  },
  {
    key: "primary_care_np_pa",
    label: "From a nurse practitioner or PA",
    unit: PER_1000,
    group: "primary",
    better: null,
    format: "rate",
    field: "P_Nurse_Vis",
    of: field("primary_care_np_pa"),
  },
  {
    key: "primary_care_specialist",
    label: "From a specialist",
    unit: PER_1000,
    group: "primary",
    better: null,
    format: "rate",
    field: "P_EM_SP_Vis",
    of: field("primary_care_specialist"),
  },
  {
    key: "primary_care_fqhc_rhc",
    label: "At a community health center or rural clinic",
    unit: PER_1000,
    group: "primary",
    better: null,
    format: "rate",
    field: "P_FQHC_RHC_Vis",
    of: field("primary_care_fqhc_rhc"),
  },
  {
    key: "ct_events",
    label: "CT scans",
    unit: PER_1000,
    group: "imaging",
    better: null,
    format: "rate",
    field: "P_CT_VIS",
    of: field("ct_events"),
  },
  {
    key: "mri_events",
    label: "MRIs",
    unit: PER_1000,
    group: "imaging",
    better: null,
    format: "rate",
    field: "P_MRI_VIS",
    of: field("mri_events"),
  },
];
export const careMetric = (key: string) => CARE_METRICS.find((m) => m.key === key)!;

/** Fewer than this and a percentile means little, so none is shown. */
export const MIN_COMPARED = 10;

export interface CareStat {
  value: number | null;
  median: number | null;
  p25: number | null;
  p75: number | null;
  /** 100 is best. Where neither direction is better, the share of the others below it. */
  percentile: number | null;
  /** This ACO against the median, as a share: 0.12 is 12% above. */
  vsMedian: number | null;
  n: number;
}

/** One figure against a set of others. The ACO itself must not be in `others`. */
export function careStat(
  value: number | null,
  others: (number | null)[],
  better: "higher" | "lower" | null,
): CareStat {
  const v = others.filter((x): x is number => x !== null && Number.isFinite(x));
  if (v.length < MIN_COMPARED)
    return {
      value,
      median: null,
      p25: null,
      p75: null,
      percentile: null,
      vsMedian: null,
      n: v.length,
    };
  const median = quantile(v, 0.5);
  return {
    value,
    median,
    p25: quantile(v, 0.25),
    p75: quantile(v, 0.75),
    percentile: value === null ? null : percentileRank(value, v, better ?? "higher"),
    vsMedian: value === null || median === 0 ? null : value / median - 1,
    n: v.length,
  };
}

export function showCare(format: CareFormat, n: number): string {
  const s =
    format === "share"
      ? `${Math.round(n * 100)}%`
      : format === "percent"
        ? `${n.toFixed(1)}%`
        : format === "dollars"
          ? `$${Math.round(n).toLocaleString("en-US")}`
          : format === "days" || format === "per100"
            ? n.toFixed(1)
            : Math.round(n).toLocaleString("en-US");
  return s.replace("-", "−");
}

// --- where the money goes -------------------------------------------------------------------

/**
 * The seven settings that make up spending per person. Ambulance is inside Part B
 * (dictionary p.20), so it is shown as a note, never as an eighth slice. CMS truncates each
 * setting on its own, so they add to within a few percent of the total, not exactly.
 */
export const SPEND_PARTS: { key: string; label: string; field: string }[] = [
  { key: "spend_inpatient", label: "Hospital stays", field: "CapAnn_INP_All" },
  { key: "spend_outpatient", label: "Outpatient facilities", field: "CapAnn_OPD" },
  { key: "spend_part_b", label: "Doctors, labs, tests, drugs", field: "CapAnn_PB" },
  { key: "spend_snf", label: "Nursing facilities", field: "CapAnn_SNF" },
  { key: "spend_home_health", label: "Home health", field: "CapAnn_HHA" },
  { key: "spend_hospice", label: "Hospice", field: "CapAnn_HSP" },
  { key: "spend_dme", label: "Medical equipment", field: "CapAnn_DME" },
];

export interface SpendPart {
  key: string;
  label: string;
  field: string;
  value: number | null;
  typical: number | null;
}

/** This ACO's spending per person by setting, beside the median of `others`. */
export function spendMix(r: AcoYear, others: AcoYear[]): SpendPart[] {
  return SPEND_PARTS.map((p) => ({
    ...p,
    value: num(r[p.key]),
    typical:
      others.length >= MIN_COMPARED
        ? quantile(
            others.flatMap((o) => num(o[p.key]) ?? []),
            0.5,
          )
        : null,
  }));
}

// --- who it serves --------------------------------------------------------------------------

export type PopulationGroup = "Age" | "Sex" | "Race and ethnicity" | "Coverage and health";

export interface PopulationShare {
  key: string;
  label: string;
  group: PopulationGroup;
  field: string;
  of: (r: AcoYear) => number | null;
}

const share = (name: string) => (r: AcoYear) => {
  const n = num(r[name]);
  const all = num(r.assigned_beneficiaries);
  return n === null || !all ? null : n / all;
};
const personYearShare = (name: string) => (r: AcoYear) => {
  const n = num(r[name]);
  const all = num(r.person_years);
  return n === null || !all ? null : n / all;
};

/** Counts are of assigned beneficiaries, from Medicare records (dictionary p.18). */
export const POPULATION: PopulationShare[] = [
  {
    key: "under_65",
    label: "Under 65",
    group: "Age",
    field: "N_Ben_Age_0_64",
    of: share("beneficiaries_under_65"),
  },
  {
    key: "65_74",
    label: "65 to 74",
    group: "Age",
    field: "N_Ben_Age_65_74",
    of: share("beneficiaries_65_74"),
  },
  {
    key: "75_84",
    label: "75 to 84",
    group: "Age",
    field: "N_Ben_Age_75_84",
    of: share("beneficiaries_75_84"),
  },
  {
    key: "85_plus",
    label: "85 or older",
    group: "Age",
    field: "N_Ben_Age_85plus",
    of: share("beneficiaries_85_plus"),
  },
  {
    key: "female",
    label: "Women",
    group: "Sex",
    field: "N_Ben_Female",
    of: share("beneficiaries_female"),
  },
  { key: "male", label: "Men", group: "Sex", field: "N_Ben_Male", of: share("beneficiaries_male") },
  {
    key: "white",
    label: "White, not Hispanic",
    group: "Race and ethnicity",
    field: "N_Ben_Race_White",
    of: share("beneficiaries_white"),
  },
  {
    key: "black",
    label: "Black",
    group: "Race and ethnicity",
    field: "N_Ben_Race_Black",
    of: share("beneficiaries_black"),
  },
  {
    key: "hispanic",
    label: "Hispanic",
    group: "Race and ethnicity",
    field: "N_Ben_Race_Hisp",
    of: share("beneficiaries_hispanic"),
  },
  {
    key: "asian",
    label: "Asian",
    group: "Race and ethnicity",
    field: "N_Ben_Race_Asian",
    of: share("beneficiaries_asian"),
  },
  {
    key: "native",
    label: "American Indian or Alaska Native",
    group: "Race and ethnicity",
    field: "N_Ben_Race_Native",
    of: share("beneficiaries_native"),
  },
  {
    key: "other_race",
    label: "Other",
    group: "Race and ethnicity",
    field: "N_Ben_Race_Other",
    of: share("beneficiaries_other_race"),
  },
  {
    key: "unknown_race",
    label: "Not recorded",
    group: "Race and ethnicity",
    field: "N_Ben_Race_Unknown",
    of: share("beneficiaries_unknown_race"),
  },
  {
    key: "dual",
    label: "On Medicare and Medicaid",
    group: "Coverage and health",
    field: "Perc_Dual",
    of: (r) => num(r.percent_dual),
  },
  {
    key: "disabled",
    label: "On Medicare for a disability",
    group: "Coverage and health",
    field: "N_AB_Year_DIS_PY ÷ N_AB_Year_PY",
    of: personYearShare("person_years_dis"),
  },
  {
    key: "esrd",
    label: "Kidney failure",
    group: "Coverage and health",
    field: "N_AB_Year_ESRD_PY ÷ N_AB_Year_PY",
    of: personYearShare("person_years_esrd"),
  },
  {
    key: "lti",
    label: "Living in a nursing home",
    group: "Coverage and health",
    field: "Perc_LTI",
    of: (r) => num(r.percent_lti),
  },
];

const TYPES = ["esrd", "dis", "agdu", "agnd"] as const;

/**
 * One risk score for the ACO: each enrollment type's CMS-HCC score, weighted by its person-years
 * this year. CMS renormalizes each type to about 1.0 nationally, so 1.00 is the national level and
 * the mix of types doesn't move it. `of` picks the benchmark-year or this year's scores; using
 * this year's weights for both isolates the change in scores from a change in mix.
 */
export function riskScore(
  r: AcoYear,
  of: "hcc_py" | "hcc_by3" | "demog_py" | "demog_by3" = "hcc_py",
): number | null {
  const [kind, when] = of.split("_") as [string, string];
  let total = 0;
  let weight = 0;
  for (const t of TYPES) {
    const w = num(r[`person_years_${t}`]);
    const s = num(r[`${kind}_${t}_${when}`]);
    if (w === null || w === 0) continue;
    if (s === null) return null;
    total += w * s;
    weight += w;
  }
  return weight === 0 ? null : total / weight;
}

// --- its clinicians and sites ----------------------------------------------------------------

export interface NetworkFigure {
  key: string;
  label: string;
  field: string;
  format: "count" | "ratio";
  of: (r: AcoYear) => number | null;
}

const sum =
  (...names: string[]) =>
  (r: AcoYear) => {
    let t = 0;
    for (const n of names) {
      const v = num(r[n]);
      if (v === null) return null;
      t += v;
    }
    return t;
  };

/** From the ACO's certified participant list and PECOS (dictionary p.24). */
export const NETWORK: NetworkFigure[] = [
  {
    key: "pcp",
    label: "Primary care doctors",
    field: "N_PCP",
    format: "count",
    of: field("clinicians_pcp"),
  },
  {
    key: "specialists",
    label: "Specialists",
    field: "N_Spec",
    format: "count",
    of: field("clinicians_specialist"),
  },
  {
    key: "np_pa",
    label: "Nurse practitioners, PAs and nurse specialists",
    field: "N_NP + N_PA + N_CNS",
    format: "count",
    of: sum("clinicians_np", "clinicians_pa", "clinicians_cns"),
  },
  {
    key: "people_per_pcp",
    label: "Patients per primary care doctor",
    field: "N_AB ÷ N_PCP",
    format: "ratio",
    of: ratio(field("assigned_beneficiaries"), field("clinicians_pcp")),
  },
  {
    key: "specialists_per_pcp",
    label: "Specialists per primary care doctor",
    field: "N_Spec ÷ N_PCP",
    format: "ratio",
    of: ratio(field("clinicians_specialist"), field("clinicians_pcp")),
  },
  {
    key: "hospitals",
    label: "Acute care hospitals",
    field: "N_Hosp",
    format: "count",
    of: field("hospitals"),
  },
  {
    key: "cah",
    label: "Critical access hospitals",
    field: "N_CAH",
    format: "count",
    of: field("critical_access_hospitals"),
  },
  {
    key: "fqhc",
    label: "Community health centers",
    field: "N_FQHC",
    format: "count",
    of: field("fqhcs"),
  },
  {
    key: "rhc",
    label: "Rural health clinics",
    field: "N_RHC",
    format: "count",
    of: field("rural_health_clinics"),
  },
];

/** What a network looks like in a word: led by hospitals or by physician groups. */
export function networkKind(r: AcoYear): "hospital" | "physician" | null {
  const h = num(r.hospitals);
  const cah = num(r.critical_access_hospitals);
  const eta = num(r.eta_hospitals);
  if (h === null || cah === null || eta === null) return null;
  return h + cah + eta > 0 ? "hospital" : "physician";
}
