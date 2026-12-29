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

const [GOLD, BLUE, PINK] = [
  "var(--option-go)",
  "var(--option-kick)",
  "var(--option-punt)",
] as const;

/** An option keeps its color everywhere, and no two options at the same moment share one. */
export const FILL: Record<Action, string> = {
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
