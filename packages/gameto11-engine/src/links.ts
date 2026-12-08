/** Share links (model spec, section 10; versions in ADR-012). */
import type { Window } from "./types";

export interface Link {
  /** The resolved slug, or null when missing or unknown. */
  a: string | null;
  b: string | null;
  aw: Window;
  bw: Window;
  seed: number;
  /** True when the link had no usable seed and one was picked: write it into the address bar. */
  seedGenerated: boolean;
  v?: string;
  /** Slugs that didn't resolve, lowercased, for the "Couldn't find" note. */
  unknown: string[];
}

const MAX_SEED = 4_294_967_295;
const VERSION = /^\d+\.\d+-[0-9a-f]{6}$/;

/** A query string as a map: the first value of each name wins. Plain code, so the engine
 * runs anywhere (no URLSearchParams in its type environment). */
function readQuery(query: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (query.startsWith("?") ? query.slice(1) : query).split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const decode = (s: string) => {
      try {
        return decodeURIComponent(s.replace(/\+/g, " "));
      } catch {
        return s;
      }
    };
    const name = decode(eq < 0 ? part : part.slice(0, eq));
    if (!out.has(name)) out.set(name, decode(eq < 0 ? "" : part.slice(eq + 1)));
  }
  return out;
}

const readWindow = (s: string | undefined): Window =>
  s?.toLowerCase() === "career" ? "career" : "peak";

function readSeed(s: string | undefined): number | null {
  if (s === undefined || !/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n <= MAX_SEED ? n : null;
}

/**
 * Reads a link's query string. `resolve` maps a lowercased slug or alias to a slug (or null);
 * `randomSeed` supplies a seed when the link has no usable one.
 */
export function parseLink(
  query: string,
  resolve: (slug: string) => string | null,
  randomSeed: () => number,
): Link {
  const q = readQuery(query);
  const unknown: string[] = [];
  const side = (name: "a" | "b"): string | null => {
    const raw = q.get(name)?.trim().toLowerCase();
    if (!raw) return null;
    const slug = resolve(raw);
    if (slug === null) unknown.push(raw);
    return slug;
  };
  const a = side("a");
  const b = side("b");
  const seed = readSeed(q.get("seed"));
  const v = q.get("v");
  return {
    a,
    b,
    aw: readWindow(q.get("aw")),
    bw: readWindow(q.get("bw")),
    seed: seed ?? randomSeed(),
    seedGenerated: seed === null,
    ...(v !== undefined && VERSION.test(v) ? { v } : {}),
    unknown,
  };
}

/** Writes a link's query string, leaving out the defaults (peak windows, no version). */
export function formatLink(l: {
  a: string;
  b: string;
  aw?: Window;
  bw?: Window;
  seed: number;
  v?: string;
}): string {
  const parts = [`a=${encodeURIComponent(l.a)}`, `b=${encodeURIComponent(l.b)}`, `seed=${l.seed}`];
  if (l.aw === "career") parts.push("aw=career");
  if (l.bw === "career") parts.push("bw=career");
  if (l.v) parts.push(`v=${l.v}`);
  return parts.join("&");
}

/** The version a link carries: the model's major.minor and six characters of the data hash. */
export function linkVersion(modelVersion: string, dataHash: string): string {
  const [major, minor] = modelVersion.split(".");
  return `${major}.${minor}-${dataHash.slice(0, 6)}`;
}

/**
 * Whether a link's game replays exactly here. Any mismatch reads "older": old engines aren't
 * kept, so the app replays the matchup and seed on the current model with a note.
 */
export function versionStatus(v: string | undefined, current: string): "current" | "older" {
  return v === undefined || v === current ? "current" : "older";
}
