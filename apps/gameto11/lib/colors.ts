/**
 * Jersey colors from the team-history file. Team colors are data, not design tokens; this only
 * decides which of them each player wears and whether the number reads in white or ink.
 */

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

function distance(a: string, b: string): number {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

export interface Kit {
  /** Jersey and shorts. null: the app's own color (no team colors on file). */
  jersey: string | null;
  trim: string | null;
  /** The number on the jersey: white or the theme's ink, whichever reads better. */
  numberInk: "white" | "ink";
}

const WHITE = "#ffffff";
const BLACK = "#000000";

function kit(jersey: string | null, trim: string | null): Kit {
  if (!jersey) return { jersey: null, trim: null, numberInk: "white" };
  return {
    jersey,
    trim,
    numberInk: contrast(jersey, WHITE) >= contrast(jersey, BLACK) ? "white" : "ink",
  };
}

/** The two kits for a matchup. When both would wear the same color, b wears the alternate. */
export function matchupKits(
  a: [string, string] | null | undefined,
  b: [string, string] | null | undefined,
): [Kit, Kit] {
  const ka = kit(a?.[0] ?? null, a?.[1] ?? null);
  if (!b) return [ka, kit(null, null)];
  if (a && distance(a[0], b[0]) < 80) {
    const alt = distance(a[0], b[1]) >= 80 ? b[1] : WHITE;
    return [ka, kit(alt, b[0])];
  }
  return [ka, kit(b[0], b[1])];
}
