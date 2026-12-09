/**
 * Era badges (PRD, "Era badges"): five, at real rule changes. A window's badge comes from its
 * middle season; the search filter keeps anyone whose career overlaps the era.
 */
export const ERAS = [
  { id: "no-clock", label: "No-clock days", from: 1946, to: 1953 },
  { id: "shot-clock", label: "Shot-clock era", from: 1954, to: 1978 },
  { id: "three-point-line", label: "Three-point line", from: 1979, to: 2003 },
  { id: "hands-off", label: "Hands-off era", from: 2004, to: 2013 },
  { id: "pace-and-space", label: "Pace and space", from: 2014, to: 9999 },
] as const;

export type EraId = (typeof ERAS)[number]["id"];

export function eraOf(seasons: [number, number]): (typeof ERAS)[number] {
  const mid = Math.floor((seasons[0] + seasons[1]) / 2);
  return ERAS.find((e) => mid <= e.to) ?? ERAS[ERAS.length - 1]!;
}
