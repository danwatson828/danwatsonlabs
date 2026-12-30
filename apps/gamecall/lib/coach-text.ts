/** Puts grades and decisions into words. */
import type { Choice, Decision, Grade } from "./coaches";

export const signed = (x: number, digits = 1) =>
  `${x > 0 && Number(x.toFixed(digits)) ? "+" : ""}${x.toFixed(digits)}`
    .replace(/^-/, "−")
    .replace(/^−(0(\.0+)?)$/, "$1");
export const between = (low: number, high: number, digits = 1) =>
  `${signed(low, digits)} to ${signed(high, digits)}`;
/** A total in points as games won: 100 points is one win. */
export const wins = (points: number) => signed(points / 100);

export function ordinal(n: number): string {
  const tens = n % 100;
  const end = tens > 10 && tens < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${end}`;
}

export const record = ({ wins: w, losses, draws }: Pick<Grade, "wins" | "losses" | "draws">) =>
  `${w}–${losses}${draws ? `–${draws}` : ""}`;
export const span = ([first, last]: [number, number]) =>
  first === last ? String(first) : `${first}–${last}`;
export const share = (part: number, of: number) =>
  of ? `${Math.round((100 * part) / of)}%` : "none";

/** Where a grade stands, from its 90% range. */
export function standing(g: Pick<Grade, "low" | "high">): "above" | "below" | "average" {
  return g.low > 0 ? "above" : g.high < 0 ? "below" : "average";
}

export const CHOICE: Record<Choice, string> = {
  go: "Go for it",
  field_goal: "Field goal",
  punt: "Punt",
  extra_point: "Extra point",
  two_point: "Go for two",
};
const DID: Record<Choice, string> = {
  go: "went for it",
  field_goal: "tried the field goal",
  punt: "punted",
  extra_point: "kicked the extra point",
  two_point: "went for two",
};
const HAPPENED: Record<string, string> = {
  first_down: "got the first down",
  first_down_penalty: "got a first down on a penalty",
  touchdown: "scored a touchdown",
  turnover_on_downs: "came up short",
  interception: "threw an interception",
  fumble_lost: "lost a fumble",
  safety: "gave up a safety",
  made: "made it",
  missed: "missed",
  blocked: "had it blocked",
  no_kick: "never got the kick off",
  success: "made it",
  failure: "failed",
  punted: "",
};

/** "tried the field goal and missed" */
export function happened({ choice, outcome }: Pick<Decision, "choice" | "outcome">): string {
  const then = HAPPENED[outcome] ?? outcome.replaceAll("_", " ");
  return then ? `${DID[choice]} and ${then}` : DID[choice];
}

export function clock(quarter: number, seconds: number): string {
  if (quarter > 4) return `${minutes(seconds)} left in overtime`;
  const left = quarter % 2 ? seconds - 900 : seconds;
  return `${minutes(left)} left in the ${ordinal(quarter)}`;
}
const minutes = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function spot(yardsToGoal: number): string {
  if (yardsToGoal === 50) return "midfield";
  return yardsToGoal > 50 ? `own ${100 - yardsToGoal}` : `opponent ${yardsToGoal}`;
}
export function lead([us, them]: [number, number]): string {
  if (us === them) return "tied";
  return us > them ? `up ${us - them}` : `down ${them - us}`;
}

/** "4th and 2 at the opponent 38, down 3, 4:12 left in the 4th" */
export function situation(d: Pick<Decision, "to_go" | "line" | "score" | "quarter" | "seconds">) {
  const what =
    d.to_go === null
      ? "After a touchdown"
      : `4th and ${d.to_go >= d.line ? "goal" : d.to_go} at ${d.line === 50 ? "" : "the "}${spot(d.line)}`;
  return `${what}, ${lead(d.score)}, ${clock(d.quarter, d.seconds)}`;
}

const ROUND = (d: Pick<Decision, "season" | "week" | "playoffs">) =>
  d.playoffs ? "playoffs" : `week ${d.week}`;
export const where = (d: Decision) =>
  `${d.season} ${ROUND(d)}, ${d.home || d.neutral ? "vs" : "at"} ${d.opponent}`;

/** One sentence on a coach's decisions, from the grade alone. */
export function takeaway(
  name: string,
  g: Grade,
  ranked: { on: boolean; from: number; of: number },
) {
  const range = `${signed(g.score)} points a season (90% range ${between(g.low, g.high)})`;
  if (g.n < ranked.from)
    return `Too few calls to judge ${name}: ${g.n} graded, and a rank takes ${ranked.from}.`;
  const middle = standing(g) === "average";
  const place = !(ranked.on && g.rank !== null)
    ? ""
    : middle
      ? // One place in a list of near-equals says more than the numbers do.
        ` Any rank from ${ordinal(g.rank_low!)} to ${ordinal(g.rank_high!)} of ${ranked.of} is plausible.`
      : ` That ranks ${ordinal(g.rank)} of ${ranked.of}, and anywhere from ${ordinal(g.rank_low!)} to ${ordinal(g.rank_high!)} is plausible.`;
  const said = {
    above: `The model estimates ${name} beat the league's usual choices by ${range.replace("+", "")}.`,
    below: `The model estimates ${name} fell short of the league's usual choices: ${range}.`,
    average: `${name}'s calls can't be told apart from the league's usual choices: ${range}.`,
  }[standing(g)];
  return said + place;
}

/** Whether a luck total is more than chance alone usually leaves. */
export function luckNote(g: Pick<Grade, "luck" | "luck_chance">) {
  return Math.abs(g.luck) > 1.645 * g.luck_chance
    ? "That's more than chance alone usually leaves after this many calls."
    : "Chance alone often leaves that much after this many calls.";
}
