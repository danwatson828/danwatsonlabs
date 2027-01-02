import "server-only";
import { gameScore } from "@dwl/player-model";
import { TARGET_SEASON } from "@/lib/players";
import type { Profile } from "@/lib/profiles";

/** A player's totals this season, all teams together, once he has played. */
export const seasonLine = (profile: Profile | undefined) =>
  profile?.lines.find((x) => x.type === "regular" && x.season === TARGET_SEASON && x.gp > 0);

/** His games, minutes and Game Score a game this season. */
export function seasonSoFar(profile: Profile | undefined) {
  const l = seasonLine(profile);
  return l && { gp: l.gp, mpg: l.min / l.gp, gs: gameScore(l) / l.gp };
}
