/** What the scoreboard and Gus Glass call each player. Names, never pronouns. */
import type { Window } from "@dwl/gameto11-engine";

const SUFFIX = /^(jr\.?|sr\.?|i{2,3}|iv|v)$/i;

/** Legends better known by another name than their last one. */
const KNOWN_AS: Record<string, string> = {
  lebron: "LeBron",
  wilt: "Wilt",
  shaq: "Shaq",
  magic: "Magic",
  kareem: "Kareem",
  kobe: "Kobe",
  giannis: "Giannis",
  hakeem: "Hakeem",
};

/** "Larry Nance Jr." → "Nance"; "Kareem Abdul-Jabbar" → "Abdul-Jabbar". */
export function shortName(full: string): string {
  const parts = full.trim().split(/\s+/);
  while (parts.length > 1 && SUFFIX.test(parts[parts.length - 1]!.replace(/,$/, ""))) parts.pop();
  return parts[parts.length - 1]!.replace(/,$/, "");
}

/** What everyone calls this player: "LeBron", or the last name. */
export function displayName(p: { slug: string; name: string }): string {
  return KNOWN_AS[p.slug] ?? shortName(p.name);
}

export function matchupNames(
  a: { slug: string; name: string },
  aw: Window,
  b: { slug: string; name: string },
  bw: Window,
): { a: string; b: string } {
  const sa = displayName(a);
  const sb = displayName(b);
  if (a.slug === b.slug)
    return aw === bw ? { a: sa, b: `${sb} (mirror)` } : { a: `${sa} (${aw})`, b: `${sb} (${bw})` };
  if (sa === sb) return { a: a.name, b: b.name };
  return { a: sa, b: sb };
}
