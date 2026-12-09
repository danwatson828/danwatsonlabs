import type { ExportedProfile, IndexEntry, Window } from "@dwl/gameto11-engine";

/** One chosen player: the index entry, the loaded profile and peak or career. */
export interface Pick {
  entry: IndexEntry;
  profile: ExportedProfile;
  window: Window;
}

export const isEstimate = (src: string): boolean => src !== "db" && src !== "curated";
