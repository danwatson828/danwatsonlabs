import type { Action } from "@dwl/gamecall-engine";

export const NAME: Record<Action, string> = {
  run: "Run",
  pass: "Pass",
  go: "Go for it",
  field_goal: "Field goal",
  punt: "Punt",
  kick_one: "Extra point",
  go_two: "Go for two",
  deep: "Kick deep",
  onside: "Onside kick",
};

const [GOLD, BLUE, PINK] = ["option-go", "option-kick", "option-punt"] as const;

/** An option keeps its color everywhere, and no two options at the same moment share one. */
export const TOKEN: Record<Action, string> = {
  run: GOLD,
  pass: PINK,
  go: GOLD,
  field_goal: BLUE,
  punt: PINK,
  kick_one: BLUE,
  go_two: GOLD,
  deep: BLUE,
  onside: GOLD,
};

export const FILL = Object.fromEntries(
  Object.entries(TOKEN).map(([action, token]) => [action, `var(--${token})`]),
) as Record<Action, string>;

/** A chance as the page writes it. */
export const percent = (p: number) =>
  p > 0 && p < 0.01 ? "<1%" : p < 1 && p > 0.99 ? ">99%" : `${Math.round(p * 100)}%`;
