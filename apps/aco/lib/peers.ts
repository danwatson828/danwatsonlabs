import type { AcoYear } from "./types";

export function sizeBand(beneficiaries: number): string {
  if (beneficiaries < 10_000) return "under 10,000";
  if (beneficiaries < 20_000) return "10,000–19,999";
  return "20,000 or more";
}

export const trackFamily = (track: string) => (track === "ENHANCED" ? "ENHANCED" : "BASIC");

/** Same year, track family, revenue category and size band (plan definition 11). */
export function peersOf(aco: AcoYear, all: AcoYear[]): AcoYear[] {
  return all.filter(
    (r) =>
      r.aco_id !== aco.aco_id &&
      trackFamily(r.track) === trackFamily(aco.track) &&
      r.revenue_category === aco.revenue_category &&
      sizeBand(r.assigned_beneficiaries) === sizeBand(aco.assigned_beneficiaries),
  );
}

export function median(values: number[]): number | null {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

export interface Gap {
  label: string;
  field: string;
  value: number;
  peer: number | null;
  /** Dollars a year above (positive) or below the peer median, spend rows only. */
  dollars: number | null;
}

const SPEND: [string, keyof AcoYear, string][] = [
  ["Inpatient", "spend_inpatient", "CapAnn_INP_All"],
  ["Skilled nursing", "spend_snf", "CapAnn_SNF"],
  ["Outpatient", "spend_outpatient", "CapAnn_OPD"],
  ["Part B", "spend_part_b", "CapAnn_PB"],
];
const USE: [string, (r: AcoYear) => number, string][] = [
  ["Admissions", (r) => r.admissions, "ADM"],
  ["SNF stays", (r) => r.snf_discharges, "P_SNF_ADM"],
  [
    "ED visits, not admitted",
    (r) => r.ed_visits - r.ed_visits_admitted,
    "P_EDV_Vis − P_EDV_Vis_HOSP",
  ],
  ["Primary care visits", (r) => r.primary_care_visits, "P_EM_PCP_Vis"],
];

export function gaps(aco: AcoYear, peers: AcoYear[]): { spend: Gap[]; use: Gap[] } {
  return {
    spend: SPEND.map(([label, key, field]) => {
      const value = aco[key] as number;
      const peer = median(peers.map((p) => p[key] as number));
      return {
        label,
        field,
        value,
        peer,
        dollars: peer === null ? null : (value - peer) * aco.person_years,
      };
    }).sort((a, b) => (b.dollars ?? 0) - (a.dollars ?? 0)),
    use: USE.map(([label, get, field]) => ({
      label,
      field,
      value: get(aco),
      peer: median(peers.map(get)),
      dollars: null,
    })),
  };
}
