import { KEY_DATES_2026_27 } from "@dwl/cba-rules";
import type { PlayerCard } from "@/lib/league";

/**
 * The next contract decision on each player, and when it comes due: the guarantee date, an
 * option, or free agency. Reads contract status from the data; the dates come from the league
 * calendar (cba-rules). Client-safe: the player table uses it.
 */

export type CallKind = "guarantee" | "playerOption" | "teamOption" | "notGuaranteedNext" | "fa";

export interface Call {
  kind: CallKind;
  /** Short label for a table cell. */
  short: string;
  /** What it means, for a tooltip. */
  tip: string;
  /** When it comes due, for sorting and grouping. */
  due: string;
  amount: number;
}

const GUARANTEE = KEY_DATES_2026_27.find((d) => d.id === "guarantee")!.date;
const DEADLINE = KEY_DATES_2026_27.find((d) => d.id === "deadline")!.date;
/** Options and free agency come due before July 1; the exact date varies by contract. */
const SUMMER = "2027-06-30";
const yy = (season: string) => season.slice(2, 4) + "-" + season.slice(5);
const m = (n: number) => `$${(n / 1_000_000).toFixed(1)}M`;

export function nextCall(c: PlayerCard): Call | undefined {
  if (c.dead) return undefined;
  const [now, next] = c.years;
  if (now?.status === "nonGuaranteed")
    return {
      kind: "guarantee",
      short: "Guarantee Jan 10",
      tip: `If he's still on the team Jan 10, his full ${m(now.salary)} is locked in. Waivers take 48 hours, so the team really has to decide by about Jan 7. Some deals are partly guaranteed already, and our source doesn't say which.`,
      due: GUARANTEE,
      amount: now.salary,
    };
  if (next?.status === "player")
    return {
      kind: "playerOption",
      short: `Player option ${yy(next.season)}`,
      tip: `He decides whether to play ${next.season} for ${m(next.salary)}. Players usually opt out if someone else would pay more.`,
      due: SUMMER,
      amount: next.salary,
    };
  if (next?.status === "team")
    return {
      kind: "teamOption",
      short: `Team option ${yy(next.season)}`,
      tip: `The team decides whether to keep him in ${next.season} for ${m(next.salary)} or let him go.`,
      due: SUMMER,
      amount: next.salary,
    };
  if (next?.status === "nonGuaranteed")
    return {
      kind: "notGuaranteedNext",
      short: `Not guaranteed ${yy(next.season)}`,
      tip: `His ${m(next.salary)} for ${next.season} isn't locked in, so he's cheap to let go and handy for matching salary in a trade.`,
      due: SUMMER,
      amount: next.salary,
    };
  if (c.freeAgency && c.years.length === 1)
    return {
      kind: "fa",
      short: `${c.freeAgency.type} 2027`,
      tip: `His contract ends after this season. ${c.freeAgency.type === "RFA" ? "He's restricted, so his team can match any offer and keep him." : "He can sign with anyone."} Until the Feb ${DEADLINE.slice(8)} deadline, his salary is useful for matching in a trade.`,
      due: SUMMER,
      amount: now?.salary ?? 0,
    };
  return undefined;
}
