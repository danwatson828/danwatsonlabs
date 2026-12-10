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

/** Legends everyone knows by one name: the tale of the tape shows that, not the full name. */
const ONE_NAME: Record<string, string> = { ...KNOWN_AS, jordan: "Jordan" };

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

/** "Paul Pierce", or "Jordan" for the legends known by one name. */
export function fullName(p: { slug: string; name: string }): string {
  return ONE_NAME[p.slug] ?? p.name;
}

/**
 * Both players' names for one matchup: short ("Pierce") for the scoreboard and the calls, or
 * full ("Paul Pierce") for the tale of the tape. Mirrors and shared surnames stay apart.
 */
export function matchupNames(
  a: { slug: string; name: string },
  aw: Window,
  b: { slug: string; name: string },
  bw: Window,
  style: "short" | "full" = "short",
): { a: string; b: string } {
  const name = style === "full" ? fullName : displayName;
  const sa = name(a);
  const sb = name(b);
  if (a.slug === b.slug)
    return aw === bw ? { a: sa, b: `${sb} (mirror)` } : { a: `${sa} (${aw})`, b: `${sb} (${bw})` };
  if (sa === sb) return { a: a.name, b: b.name };
  return { a: sa, b: sb };
}
