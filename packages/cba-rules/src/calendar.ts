/**
 * The 2026-27 calendar: the dates when the rules change what a team can do. Dates come from
 * NBA.com key dates (https://www.nba.com/news/key-dates, updated Dec 7, 2026); what each one
 * changes comes from the CBA (docs/cba/trade-rules.md, cap-and-tax.md). The 2027 draft and the
 * start of free agency weren't published yet, so they aren't here.
 */

export type DateKind = "season" | "trade" | "roster" | "money";

export interface KeyDate {
  id: string;
  /** ISO date; `end` for a span (All-Star break, play-in). */
  date: string;
  end?: string;
  label: string;
  /** What changes, in plain words. */
  what: string;
  /** Where the date and the rule come from. */
  source: string;
  kind: DateKind;
}

const NBA = "NBA.com key dates";

export const KEY_DATES_2026_27: KeyDate[] = [
  {
    id: "camp",
    date: "2026-09-29",
    label: "Training camps open",
    what: "Preseason games start Oct 3. Rosters must be set by 5 p.m. ET on Oct 19.",
    source: NBA,
    kind: "season",
  },
  {
    id: "opening",
    date: "2026-10-20",
    label: "Regular season opens",
    what: "82 games through Apr 11. A roster carries 14 or 15 standard contracts in season.",
    source: `${NBA}; Art. XXIX §2`,
    kind: "season",
  },
  {
    id: "dec15",
    date: "2026-12-15",
    label: "Summer signings become tradable",
    what: "Free agents signed this summer can be traded from the later of Dec 15 or three months after signing. Until the deadline, a trade of three or more players for fewer may include more than one minimum-salary player.",
    source: "Art. VII §8(d)(ii); trade-rules.md D1, C2",
    kind: "trade",
  },
  {
    id: "tenday",
    date: "2027-01-05",
    label: "10-day contracts open",
    what: "Teams can sign players to 10-day contracts: short-term depth without a guarantee.",
    source: `${NBA}; Art. II §9`,
    kind: "roster",
  },
  {
    id: "guarantee",
    date: "2027-01-10",
    label: "Contracts guaranteed",
    what: "Every contract still on a roster becomes guaranteed for the season. Waivers take 48 hours, so a release has to be filed by about Jan 7.",
    source: NBA,
    kind: "money",
  },
  {
    id: "jan15",
    date: "2027-01-15",
    label: "Big Bird re-signings tradable",
    what: "Players re-signed with Bird rights over the cap with a raise above 120% can be traded from the later of Jan 15 or three months after signing.",
    source: "Art. VII §8(d)(iii); trade-rules.md D1",
    kind: "trade",
  },
  {
    id: "deadline",
    date: "2027-02-11",
    label: "Trade deadline",
    what: "Last day to trade until the season ends. Players acquired with an exception by Dec 16 can be combined with other salary from Feb 10.",
    source: `${NBA}; trade-rules.md C1, D6`,
    kind: "trade",
  },
  {
    id: "allstar",
    date: "2027-02-19",
    end: "2027-02-24",
    label: "All-Star break",
    what: "No games Feb 19–24 (All-Star in Phoenix). Teams return for the last 25 or so games.",
    source: NBA,
    kind: "season",
  },
  {
    id: "waiver",
    date: "2027-03-01",
    label: "Playoff eligibility waiver deadline",
    what: "A player waived after this date can't play in the playoffs for a new team: the buyout market closes.",
    source: `${NBA}; Art. XXIX §4`,
    kind: "roster",
  },
  {
    id: "end",
    date: "2027-04-11",
    label: "Regular season ends",
    what: "The luxury tax is charged on Tax Team Salary at the start of each team's last game. A team over the second apron then can't trade its first-round pick seven drafts out.",
    source: `${NBA}; Art. VII §2(d)(1)(i), §2(e)(4)`,
    kind: "money",
  },
  {
    id: "playin",
    date: "2027-04-13",
    end: "2027-04-16",
    label: "Play-in tournament",
    what: "Seeds 7–10 in each conference play for the last two playoff spots.",
    source: NBA,
    kind: "season",
  },
  {
    id: "playoffs",
    date: "2027-04-17",
    label: "Playoffs begin",
    what: "Playoff rosters were set Apr 12 (3 p.m. ET).",
    source: NBA,
    kind: "season",
  },
];

const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
};

/** Calendar days from `from` to `to` (negative if `to` is earlier). Art. XLII §2. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** Dates on or after today, counting a span that's still under way, in order. */
export function upcoming(dates: readonly KeyDate[], today: string): KeyDate[] {
  return dates.filter((d) => (d.end ?? d.date) >= today);
}

export type Phase = "preseason" | "early" | "trade" | "stretch" | "postseason";

const PHASE_LABEL: Record<Phase, string> = {
  preseason: "Preseason",
  early: "Early season: summer signings can't be traded yet",
  trade: "Trade season",
  stretch: "After the deadline: no trades, buyouts until Mar 1",
  postseason: "Postseason",
};

/**
 * Where the season is on `today`. Deadline day itself is still trade season: NBA.com gives the
 * date only, so the engine treats the whole day as before the deadline (trade-rules.md, note 7).
 */
export function seasonPhase(
  dates: readonly KeyDate[],
  today: string,
): {
  phase: Phase;
  label: string;
  next?: KeyDate;
  daysToNext?: number;
  daysToDeadline?: number;
} {
  const at = (id: string) => dates.find((d) => d.id === id)!.date;
  const phase: Phase =
    today < at("opening")
      ? "preseason"
      : today < at("dec15")
        ? "early"
        : today <= at("deadline")
          ? "trade"
          : today <= at("end")
            ? "stretch"
            : "postseason";
  const next = dates.find((d) => d.date >= today && d.date !== today) ?? undefined;
  const toDeadline = daysBetween(today, at("deadline"));
  return {
    phase,
    label: PHASE_LABEL[phase],
    next,
    daysToNext: next ? daysBetween(today, next.date) : undefined,
    daysToDeadline: toDeadline >= 0 ? toDeadline : undefined,
  };
}
