import type { PlayerCard } from "@/lib/league";

/**
 * Game Score a game from here on, for judging a player today: his projection updated by this
 * season's games. Undefined for dead money and players with nothing to go on.
 */
export const nowGs = (c: PlayerCard): number | undefined =>
  c.dead ? undefined : (c.now ?? c.gs ?? c.rookie?.gs);
