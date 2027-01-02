import type { PlayerCard } from "@/lib/league";

/**
 * What a player's deal is worth beyond his pay. A rookie with no projection yet counts at what
 * his draft slot usually returns over four seasons, updated by his games this season. Undefined when
 * there's nothing to go on.
 */
export const dealWorth = (c: PlayerCard): number | undefined =>
  c.surplus ?? c.rookie?.valueNow ?? c.rookie?.value;
