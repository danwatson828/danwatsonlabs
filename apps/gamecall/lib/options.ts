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

/** Chances as whole percentages that add to 100, by giving spare points to the largest remainders. */
export function shares(chances: readonly number[]): number[] {
  const total = chances.reduce((a, b) => a + b, 0);
  const exact = chances.map((c) => (100 * c) / total);
  const whole = exact.map(Math.floor);
  const spare = 100 - whole.reduce((a, b) => a + b, 0);
  exact
    .map((x, i) => ({ i, rest: x - whole[i]! }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, spare)
    .forEach(({ i }) => whole[i]!++);
  return whole;
}
