/** Loads the static export from /data (copied there by scripts/copy-data.mjs). */
import type { ExportedProfile, IndexEntry } from "@dwl/gameto11-engine";
import type { TeamRow } from "./search";

export interface IndexFile {
  asOf: string;
  source: string;
  snapshotSha256: string;
  /** Covers everything exported, hand-kept ratings included: the share link's data hash. */
  dataSha256: string;
  dataVersion: string;
  players: number;
  index: IndexEntry[];
}

async function json<T>(path: string): Promise<T> {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
}

export const loadIndex = () => json<IndexFile>("/data/index.json");
export const loadTeams = () => json<TeamRow[]>("/data/teams.json");
export const loadLooks = () => json<Record<string, string>[]>("/data/looks.json");

const cache = new Map<string, Promise<ExportedProfile>>();
export function loadPlayer(slug: string): Promise<ExportedProfile> {
  let p = cache.get(slug);
  if (!p) {
    p = json<ExportedProfile>(`/data/players/${slug}.json`);
    p.catch(() => cache.delete(slug));
    cache.set(slug, p);
  }
  return p;
}

/** Each franchise once, by its most recent name: for the team filter. */
export function franchises(teams: readonly TeamRow[]): { code: string; name: string }[] {
  const latest = new Map<string, TeamRow>();
  for (const t of teams) {
    const cur = latest.get(t.franchise);
    if (!cur || t.from > cur.from) latest.set(t.franchise, t);
  }
  return [...latest.values()]
    .map((t) => ({ code: t.franchise, name: `${t.city} ${t.name}` }))
    .sort((x, y) => x.name.localeCompare(y.name));
}
