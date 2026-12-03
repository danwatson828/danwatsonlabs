export const SIZE_BANDS = ["under 10,000", "10,000–19,999", "20,000 or more"];

export function sizeBand(beneficiaries: number): string {
  return SIZE_BANDS[beneficiaries < 10_000 ? 0 : beneficiaries < 20_000 ? 1 : 2]!;
}

export const trackFamily = (track: string) => (track === "ENHANCED" ? "ENHANCED" : "BASIC");

export function median(values: number[]): number | null {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}
