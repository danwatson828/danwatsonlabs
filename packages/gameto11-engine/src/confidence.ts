/** Confidence tags (model spec, section 4): a matchup is only as solid as its thinner side. */
import type { Confidence, Profile } from "./types";

const ORDER: readonly Confidence[] = ["solid", "some-gaps", "thin"];

export function matchupConfidence(a: Profile, b: Profile): Confidence {
  return ORDER[Math.max(ORDER.indexOf(a.confidence), ORDER.indexOf(b.confidence))]!;
}
