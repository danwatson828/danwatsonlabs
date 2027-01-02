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
    what: "Players signed as free agents this summer can be traded from Dec 15, or three months after they signed if that's later. Until the deadline, a team sending three or more players for fewer can include more than one on a minimum deal.",
    source: "Art. VII §8(d)(ii); trade-rules.md D1, C2",
    kind: "trade",
  },
  {
    id: "tenday",
    date: "2027-01-05",
    label: "10-day contracts open",
    what: "Teams can sign players for 10 days at a time. It's a cheap way to cover for injuries or try someone out.",
    source: `${NBA}; Art. II §9`,
    kind: "roster",
  },
  {
    id: "guarantee",
    date: "2027-01-10",
    label: "Contracts guaranteed",
    what: "Anyone still on a roster gets paid for the whole season. Waivers take 48 hours, so teams really have to decide by about Jan 7.",
    source: NBA,
    kind: "money",
  },
  {
    id: "jan15",
    date: "2027-01-15",
    label: "Big re-signings tradable",
    what: "If a team over the cap re-signed its own player with a raise of more than 20%, it can trade him from Jan 15, or three months after he signed if that's later.",
    source: "Art. VII §8(d)(iii); trade-rules.md D1",
    kind: "trade",
  },
  {
    id: "deadline",
    date: "2027-02-11",
    label: "Trade deadline",
    what: "Last day to trade until the season ends. Players a team picked up with an exception by Dec 16 can be packaged with other salaries from Feb 10.",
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
    label: "Buyout cutoff for the playoffs",
    what: "Anyone let go after this date can't play in the playoffs for a new team, so the buyout market dries up.",
    source: `${NBA}; Art. XXIX §4`,
    kind: "roster",
  },
  {
    id: "end",
    date: "2027-04-11",
    label: "Regular season ends",
    what: "The tax bill is set by each team's payroll when its last game starts. Any team over the second apron then loses the right to trade its first-round pick seven drafts out.",
    source: `${NBA}; Art. VII §2(d)(1)(i), §2(e)(4)`,
    kind: "money",
  },
  {
    id: "playin",
    date: "2027-04-13",
    end: "2027-04-16",
    label: "Play-in tournament",
    what: "The 7th to 10th teams in each conference play for the last two playoff spots.",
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
