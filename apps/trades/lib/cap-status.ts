import type { CapPosition } from "@dwl/cba-rules";
import { money } from "@/lib/format";

/** A two-or-three-word tag for where a team sits, and whether it's a constraint. */
export function capStatus(p: CapPosition): { label: string; tight: boolean } {
  if (p.overSecondApron > 0) return { label: "Over 2nd apron", tight: true };
  if (p.overFirstApron > 0) return { label: "Over 1st apron", tight: true };
  if (p.overTax > 0) return { label: "Over the tax", tight: true };
  if (p.overCap > 0) return { label: "Over the cap", tight: false };
  return { label: `${money(p.underCap)} in room`, tight: false };
}
