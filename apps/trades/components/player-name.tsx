"use client";

import { usePlayerDrawer } from "@/components/player-drawer";
import type { PlayerCard } from "@/lib/league";

/** A player's name that opens his side panel. Use it anywhere a name appears. */
export function PlayerName({ card, className = "" }: { card: PlayerCard; className?: string }) {
  const { open } = usePlayerDrawer();
  return (
    <button
      type="button"
      onClick={() => open(card)}
      className={`truncate text-left font-semibold text-ink hover:underline ${className}`}
    >
      {card.name}
    </button>
  );
}
