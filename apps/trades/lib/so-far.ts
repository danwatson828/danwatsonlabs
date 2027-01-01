import "server-only";
import { gameScore } from "@dwl/player-model";
import { TARGET_SEASON } from "@/lib/players";
import type { Profile } from "@/lib/profiles";

/** A player's games and Game Score a game this season, all teams together. */
export function seasonSoFar(profile: Profile | undefined): { gp: number; gs: number } | undefined {
  const l = profile?.lines.find((x) => x.type === "regular" && x.season === TARGET_SEASON);
  return l && l.gp > 0 ? { gp: l.gp, gs: gameScore(l) / l.gp } : undefined;
}
