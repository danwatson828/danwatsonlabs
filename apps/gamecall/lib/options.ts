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

/** A chance as the page writes it. */
export const percent = (p: number) =>
  p > 0 && p < 0.01 ? "<1%" : p < 1 && p > 0.99 ? ">99%" : `${Math.round(p * 100)}%`;
