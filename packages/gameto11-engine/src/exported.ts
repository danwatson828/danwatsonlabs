/**
 * The pipeline's player files (data/gameto11/players/<slug>.json, written by
 * pipelines/nba/gameto11_export.py) and the mapping to the engine's Profile.
 */
import { TYPICAL_MENTAL } from "./params";
import type {
  Body,
  BodyField,
  ChosenMove,
  Confidence,
  Field,
  Profile,
  RatingField,
  Ratings,
  Window,
} from "./types";

interface Value {
  v: number;
  sd?: number;
  src: string;
  note?: string;
}

interface Rating {
  z: number;
  sd: number;
  w: number;
  src: string;
}

export interface ExportedWindow {
  seasons: [number, number];
  era: string;
  team: { franchise: string; name: string; colors: [string, string] | null; note?: string } | null;
  ratings: Record<RatingField, Rating>;
  /** The average body for this window's era and the player's position: his usual opponent. */
  opponent: Body;
  /** The average body for this window's era, every position. */
  field: Body;
  coverage: Record<string, number>;
  confidence: Confidence;
}

export interface ExportedProfile {
  slug: string;
  aliases: string[];
  dbPlayerId: number;
  name: string;
  years: [number, number];
  position: string;
  featured: boolean;
  body: Record<BodyField, Value>;
  jerseyNumber: { v: string; src: string } | null;
  teams: { franchise: string; seasons: [number, number]; games: number }[];
  peak: ExportedWindow;
  career: ExportedWindow;
  shotMix: { rim: number; post: number; floater: number; mid: number; three: number; src: string };
  signatureMoves: { move: ChosenMove; label: string }[];
  allDefense: { v: number; src: string };
  dpoy: { v: number; src: string };
  /** Curated mental ratings, 0-100 (ADR-013). Absent: a typical player (50s). */
  mental?: {
    competitiveness: number;
    clutch: number;
    aura: number;
    src: string;
    /** What the ratings rest on, in a line. */
    note?: string;
  };
  /** A curated lift, in standard deviations, added to every skill rating (PRD, "Scalabrine").
   * Absent for everyone else. */
  skillBoost?: number;
  /** For that player only: the athletic ratings his card shows (estimated like anyone's). The
   * engine never reads it. */
  onCard?: Partial<Record<BodyField, Value>>;
  asOf: string;
}

/** One entry of data/gameto11/index.json, for search. */
export interface IndexEntry {
  slug: string;
  aliases: string[];
  name: string;
  years: [number, number];
  position: string;
  teams: string[];
  featured: boolean;
  /** Starred and listed first in search: a featured player picked for being great. */
  legend: boolean;
  confidence: Confidence;
}

/** The engine's view of one player in one window. */
export function fromExport(p: ExportedProfile, window: Window): Profile {
  const w = p[window];
  const body = {} as Profile["body"];
  const ratings = {} as Ratings;
  const sd: Partial<Record<Field, number>> = {};
  for (const [k, val] of Object.entries(p.body) as [BodyField, Value][]) {
    body[k] = val.v;
    if (val.sd) sd[k] = val.sd;
  }
  const boost = p.skillBoost ?? 0;
  for (const [k, r] of Object.entries(w.ratings) as [RatingField, Rating][]) {
    // Every rating is "higher is better" except fouling, which the boost lowers.
    ratings[k] = r.z + (k === "foulProne" ? -boost : boost);
    if (r.sd) sd[k] = r.sd;
  }
  const { rim, post, floater, mid, three } = p.shotMix;
  return {
    slug: p.slug,
    name: p.name,
    window,
    body,
    ratings,
    sd,
    shotMix: { rim, post, floater, mid, three },
    signatureMoves: p.signatureMoves.map((m) => m.move),
    mental: p.mental
      ? {
          competitiveness: p.mental.competitiveness,
          clutch: p.mental.clutch,
          aura: p.mental.aura,
        }
      : { ...TYPICAL_MENTAL },
    confidence: w.confidence,
    opponent: { ...w.opponent },
    field: { ...w.field },
  };
}
