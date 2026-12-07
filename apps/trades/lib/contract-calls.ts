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
      tip: `${m(now.salary)} becomes guaranteed for the season if still on the roster on Jan 10. Waivers take 48 hours, so a release has to start by about Jan 7. (Status as the contract source marks it; some deals carry partial guarantees.)`,
      due: GUARANTEE,
      amount: now.salary,
    };
  if (next?.status === "player")
    return {
      kind: "playerOption",
      short: `Player option ${yy(next.season)}`,
      tip: `${m(next.salary)} for ${next.season} is the player's call, made before free agency. Expect an opt-out when the market would pay more.`,
      due: SUMMER,
      amount: next.salary,
    };
  if (next?.status === "team")
    return {
      kind: "teamOption",
      short: `Team option ${yy(next.season)}`,
      tip: `${m(next.salary)} for ${next.season} is the team's call: pick it up, or decline and clear the salary.`,
      due: SUMMER,
      amount: next.salary,
    };
  if (next?.status === "nonGuaranteed")
    return {
      kind: "notGuaranteedNext",
      short: `Not guaranteed ${yy(next.season)}`,
      tip: `${m(next.salary)} for ${next.season} isn't guaranteed: cheap to keep as salary in a trade, cheap to waive.`,
      due: SUMMER,
      amount: next.salary,
    };
  if (c.freeAgency && c.years.length === 1)
    return {
      kind: "fa",
      short: `${c.freeAgency.type} 2027`,
      tip: `Contract ends after this season. ${c.freeAgency.type === "RFA" ? "Restricted: the team can match any offer sheet." : "Unrestricted: can sign anywhere."} Until the Feb ${DEADLINE.slice(8)} deadline the expiring salary is useful for matching in trades.`,
      due: SUMMER,
      amount: now?.salary ?? 0,
    };
  return undefined;
}
