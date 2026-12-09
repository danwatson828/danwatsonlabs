/** Small display helpers. */

/** 78 → 6'6". */
export function feetInches(inches: number): string {
  const t = Math.round(inches);
  return `${Math.floor(t / 12)}'${t % 12}"`;
}

/** 0.634 → 63. */
export const pct = (p: number): number => Math.round(p * 100);

/** 1984 → 1984-85. */
export const seasonLabel = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;

/** [1984, 2002] → "1984–2003": the last season ends the next calendar year. */
export const yearsLabel = ([from, to]: [number, number]): string =>
  from === to ? seasonLabel(from) : `${from}–${to + 1}`;

export const POSITION_NAMES: Record<string, string> = { G: "Guard", F: "Forward", C: "Center" };

export function positionLabel(p: string): string {
  return p
    .split("-")
    .map((x) => POSITION_NAMES[x] ?? x)
    .join("-");
}

export const MOVE_LABELS: Record<string, string> = {
  drive: "Drive",
  post: "Post-up",
  floater: "Floater",
  pullup: "Pull-up",
  fadeaway: "Fadeaway",
  three: "Deep shot",
  putback: "Putback",
};
