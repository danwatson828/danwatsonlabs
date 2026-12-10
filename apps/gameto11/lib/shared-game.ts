/**
 * The game a shared link replays, played on the server for the link's preview card: same engine,
 * same seed, same data, so the preview shows the score the link plays out.
 */
import {
  fromExport,
  MODEL_VERSION,
  parseLink,
  playGame,
  type ExportedProfile,
  type Side,
} from "@dwl/gameto11-engine";
import { matchupKits, type Kit } from "./colors";
import type { IndexFile } from "./data";
import { matchupNames } from "./names";
import { resolver } from "./search";

export interface SharedGame {
  names: { a: string; b: string };
  score: [number, number];
  winner: Side;
  /** The jerseys the game was played in, for the card's color stripes. */
  kits: [Kit, Kit];
}

/** "Jordan beats LeBron 11–8": the preview's title. */
export function shareTitle(g: SharedGame): string {
  const w = g.winner;
  const l: Side = w === "a" ? "b" : "a";
  const hi = Math.max(...g.score);
  const lo = Math.min(...g.score);
  return `${g.names[w]} beats ${g.names[l]} ${hi}–${lo}`;
}

/**
 * Null when the link doesn't name a whole game (two players and a seed) or the data won't load:
 * the preview then falls back to the plain card. `origin` serves the static export in /data.
 */
export async function sharedGame(query: string, origin: string): Promise<SharedGame | null> {
  if (!new URLSearchParams(query).get("seed")) return null;
  // Cached for an hour, keyed on the model version: a new model ships with its own export, so
  // a cached file from the old one must not reach the new engine.
  const get = async <T>(path: string): Promise<T> => {
    const url = new URL(path, origin);
    url.searchParams.set("m", MODEL_VERSION);
    const r = await fetch(url, { next: { revalidate: 3600 } });
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return (await r.json()) as T;
  };
  try {
    const idx = await get<IndexFile>("/data/index.json");
    const link = parseLink(query, resolver(idx.index), () => 0);
    if (!link.a || !link.b || link.seedGenerated) return null;
    const [pa, pb] = await Promise.all([
      get<ExportedProfile>(`/data/players/${link.a}.json`),
      get<ExportedProfile>(`/data/players/${link.b}.json`),
    ]);
    const log = playGame(fromExport(pa, link.aw), fromExport(pb, link.bw), link.seed, {
      dataVersion: idx.dataVersion,
    });
    const ea = idx.index.find((p) => p.slug === link.a)!;
    const eb = idx.index.find((p) => p.slug === link.b)!;
    return {
      names: matchupNames(ea, link.aw, eb, link.bw, "full"),
      score: log.final.score,
      winner: log.final.winner,
      kits: matchupKits(pa[link.aw].team?.colors, pb[link.bw].team?.colors),
    };
  } catch {
    return null;
  }
}
