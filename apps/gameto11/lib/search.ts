/**
 * Player search over the static index: names, aliases and team names in one box, plus era,
 * position and legends filters. Pure, so it's tested without the app.
 */
import type { IndexEntry } from "@dwl/gameto11-engine";
import { ERAS, type EraId } from "./eras";

export interface TeamRow {
  franchise: string;
  from: number;
  to: number | null;
  city: string;
  name: string;
}

export interface Filters {
  era?: EraId;
  position?: "G" | "F" | "C";
  legends?: boolean;
  /** Franchise code: everyone who played for it, under any of its names. */
  team?: string;
}

export function normalize(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function passes(p: IndexEntry, f: Filters): boolean {
  if (f.legends && !p.featured) return false;
  if (f.team && !p.teams.includes(f.team)) return false;
  if (f.position && !p.position.includes(f.position)) return false;
  if (f.era) {
    const e = ERAS.find((x) => x.id === f.era)!;
    if (p.years[1] < e.from || p.years[0] > e.to) return false;
  }
  return true;
}

/** For each team name in history, the franchise and seasons it covers. */
function teamMatches(teams: readonly TeamRow[], q: string): TeamRow[] {
  if (q.length < 3) return [];
  return teams.filter((t) => {
    const names = [`${t.city} ${t.name}`, t.name, t.city, t.franchise].map(normalize);
    return names.some((n) => n === q || n.startsWith(q) || (q.length >= 4 && n.includes(q)));
  });
}

function score(p: IndexEntry, q: string, tokens: string[], teamHits: TeamRow[]): number {
  const slugQ = q.replace(/ /g, "-");
  if (p.slug === slugQ || p.aliases.includes(slugQ)) return 1000;
  const name = normalize(p.name);
  if (name === q) return 900;
  if (name.startsWith(q)) return 700;
  const words = name.split(" ");
  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return 500;
  const team = teamHits.some(
    (t) =>
      p.teams.includes(t.franchise) && p.years[1] >= t.from && p.years[0] <= (t.to ?? Infinity),
  );
  return team ? 300 : 0;
}

const byFame = (a: IndexEntry, b: IndexEntry) =>
  Number(b.featured) - Number(a.featured) ||
  b.years[1] - b.years[0] - (a.years[1] - a.years[0]) ||
  a.name.localeCompare(b.name);

export function searchPlayers(
  index: readonly IndexEntry[],
  teams: readonly TeamRow[],
  query: string,
  filters: Filters = {},
  limit = 30,
): IndexEntry[] {
  const q = normalize(query);
  const pool = index.filter((p) => passes(p, filters));
  if (!q) return [...pool].sort(byFame).slice(0, limit);
  const tokens = q.split(" ");
  const teamHits = teamMatches(teams, q);
  return pool
    .map((p) => ({ p, s: score(p, q, tokens, teamHits) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || byFame(x.p, y.p))
    .slice(0, limit)
    .map((x) => x.p);
}

/** "Surprise me": a legend half the time, anyone the rest. */
export function surprise(
  index: readonly IndexEntry[],
  filters: Filters,
  rnd: () => number,
  not?: string,
): IndexEntry | null {
  const pool = index.filter((p) => passes(p, filters) && p.slug !== not);
  const legends = pool.filter((p) => p.featured);
  const from = legends.length && rnd() < 0.5 ? legends : pool;
  return from.length ? from[Math.floor(rnd() * from.length)]! : null;
}

/** Slug or alias (any case) → slug, for share links. */
export function resolver(index: readonly IndexEntry[]): (s: string) => string | null {
  const map = new Map<string, string>();
  for (const p of index) {
    map.set(p.slug, p.slug);
    for (const a of p.aliases) if (!map.has(a)) map.set(a, p.slug);
  }
  return (s) => map.get(s.toLowerCase()) ?? null;
}
