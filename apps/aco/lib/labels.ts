/** Pixels per character of footer text, rounded up so labels never touch. */
const CHARACTER = 7.4;
const GAP = 8;

interface Label {
  x: number;
  label: string;
  main?: boolean;
}

export const halfWidth = (label: string) => (label.length * CHARACTER) / 2;

/** The labels that fit on one line without touching. Main ones are placed first. */
export function keepLabels<T extends Label>(labels: T[]): T[] {
  const kept: T[] = [];
  for (const l of labels.toSorted((a, b) => Number(b.main ?? false) - Number(a.main ?? false))) {
    if (kept.every((k) => Math.abs(k.x - l.x) >= halfWidth(k.label) + halfWidth(l.label) + GAP))
      kept.push(l);
  }
  return labels.filter((l) => kept.includes(l));
}
