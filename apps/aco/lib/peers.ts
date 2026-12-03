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
