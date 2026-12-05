import { addDays, addMonths, capYearStart, readable } from "./dates";
import type { LeagueYear } from "./league";
import type { MatchingMethod, VerdictStatus } from "./matching";

const usd = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// ---------- Aggregation limits: Art. VII §6(j)(4) ----------

export interface OutgoingPlayer {
  name: string;
  /** ISO date the team acquired him using an exception (not cap room), if it did. */
  acquiredViaExceptionOn?: string;
  /**
   * A "Minimum Traded Player" (§6(j)(4)(ii)): on his minimum salary this season, or, for a trade
   * between the end of the regular season and June 30, next season.
   */
  minimumTradedPlayer?: boolean;
}

export interface AggregationInput {
  tradeDate: string;
  /** The matching method the trade uses (from checkSalaryMatching). */
  method: MatchingMethod;
  outgoing: OutgoingPlayer[];
  /** Number of players the team takes back. */
  incomingCount: number;
}

export interface LimitVerdict {
  status: VerdictStatus;
  rules: string[];
  explanation: string;
}

/**
 * Limits that apply when a team combines two or more players' salaries under the aggregated or
 * expanded traded player exception (§6(j)(4)). Room trades aren't covered by §6(j)(4).
 */
export function checkAggregation(input: AggregationInput, league: LeagueYear): LimitVerdict {
  const { tradeDate, outgoing } = input;
  const aggregating =
    outgoing.length >= 2 && (input.method === "aggregated" || input.method === "expanded");
  if (!aggregating) {
    return {
      status: "legal",
      rules: [],
      explanation: "No salaries are combined, so no aggregation limits apply.",
    };
  }

  const problems: string[] = [];
  const rules: string[] = [];

  // (i) two months after being acquired with an exception
  const dayBeforeDeadline = addDays(league.tradeDeadline, -1);
  const decSixteen = `${capYearStart(tradeDate)}-12-16`;
  for (const p of outgoing) {
    if (!p.acquiredViaExceptionOn) continue;
    const free = addMonths(p.acquiredViaExceptionOn, 2);
    const released = p.acquiredViaExceptionOn <= decSixteen && tradeDate >= dayBeforeDeadline;
    if (tradeDate < free && !released) {
      const until =
        p.acquiredViaExceptionOn <= decSixteen && dayBeforeDeadline < free
          ? dayBeforeDeadline
          : free;
      problems.push(
        `${p.name} was acquired ${readable(p.acquiredViaExceptionOn)} and can't be combined with other salary until ${readable(until)}`,
      );
      if (!rules.includes("Art. VII §6(j)(4)(i)")) rules.push("Art. VII §6(j)(4)(i)");
    }
  }

  // (ii) three or more out for fewer back: at most one minimum player, outside Dec 15 – deadline
  const inWindow =
    tradeDate >= `${capYearStart(tradeDate)}-12-15` && tradeDate <= league.tradeDeadline;
  const minimums = outgoing.filter((p) => p.minimumTradedPlayer);
  if (
    !inWindow &&
    outgoing.length >= 3 &&
    input.incomingCount < outgoing.length &&
    minimums.length > 1
  ) {
    problems.push(
      `sending ${outgoing.length} players for ${input.incomingCount} can include only one minimum-salary player outside Dec 15 to the deadline, and this includes ${minimums.length} (${minimums.map((p) => p.name).join(", ")})`,
    );
    rules.push("Art. VII §6(j)(4)(ii)");
  }

  if (problems.length > 0) {
    return {
      status: "not_legal",
      rules,
      explanation: `Can't combine these salaries: ${problems.join("; ")}.`,
    };
  }
  return { status: "legal", rules: [], explanation: "Combining these salaries is allowed." };
}

// ---------- Cash: Art. VII §8(a) ----------

/** Most a team may pay, and separately receive, in trades in a season: 5.15% of the cap (§8(a)). */
export function cashLimit(league: LeagueYear): number {
  return 0.0515 * league.salaryCap;
}

export interface CashInput {
  /** Cash already paid in trades this season. */
  paidSoFar?: number;
  /** Cash already received in trades this season. */
  receivedSoFar?: number;
  /** Cash paid in this trade. */
  paying?: number;
  /** Cash received in this trade. */
  receiving?: number;
  /** Apron Team Salary after the trade (row I bars paying cash over the second apron). */
  apronSalaryAfter: number;
}

export interface CashVerdict extends LimitVerdict {
  payRemaining: number;
  receiveRemaining: number;
}

export function checkCash(input: CashInput, league: LeagueYear): CashVerdict {
  const limit = cashLimit(league);
  const paid = (input.paidSoFar ?? 0) + (input.paying ?? 0);
  const received = (input.receivedSoFar ?? 0) + (input.receiving ?? 0);
  const problems: string[] = [];
  const rules: string[] = [];

  if (paid > limit) {
    problems.push(`it would pay ${usd(paid)} this season, over the ${usd(limit)} limit`);
    rules.push("Art. VII §8(a)");
  }
  if (received > limit) {
    problems.push(`it would receive ${usd(received)} this season, over the ${usd(limit)} limit`);
    if (!rules.includes("Art. VII §8(a)")) rules.push("Art. VII §8(a)");
  }
  if ((input.paying ?? 0) > 0 && input.apronSalaryAfter > league.secondApron) {
    problems.push("a team over the second apron after the trade can't pay cash");
    rules.push("Art. VII §2(e)(4) row I");
  }

  const payRemaining = Math.max(0, limit - paid);
  const receiveRemaining = Math.max(0, limit - received);
  if (problems.length > 0) {
    return {
      status: "not_legal",
      rules,
      explanation: `Cash isn't allowed: ${problems.join("; ")}.`,
      payRemaining,
      receiveRemaining,
    };
  }
  return {
    status: "legal",
    rules: [],
    explanation: `Cash is within the limit. Left this season: ${usd(payRemaining)} to pay, ${usd(receiveRemaining)} to receive.`,
    payRemaining,
    receiveRemaining,
  };
}

// ---------- Roster size: Art. XXIX §2 ----------

export interface RosterInput {
  phase: "regular_season" | "offseason";
  /**
   * Players before the trade. In season: standard contracts on the active and inactive lists.
   * Off season: everyone, two-way included (§2(d)).
   */
  playersBefore: number;
  playersIn: number;
  playersOut: number;
  /** In season: two-way players on the active or inactive list; each raises both limits by one (§2(c)). */
  twoWayOnLists?: number;
}

export interface RosterVerdict {
  status: "legal" | "short_for_now" | "needs_roster_move";
  playersAfter: number;
  rules: string[];
  explanation: string;
}

export function checkRoster(input: RosterInput): RosterVerdict {
  const after = input.playersBefore + input.playersIn - input.playersOut;
  if (input.phase === "offseason") {
    return after > 21
      ? {
          status: "needs_roster_move",
          playersAfter: after,
          rules: ["Art. XXIX §2(d)"],
          explanation: `Would have ${after} players; the off-season limit is 21. Someone has to be waived or traded.`,
        }
      : {
          status: "legal",
          playersAfter: after,
          rules: [],
          explanation: `${after} players, within the off-season limit of 21.`,
        };
  }

  const extra = input.twoWayOnLists ?? 0;
  const max = 15 + extra;
  const min = 14 + extra;
  const shortMin = 12 + extra;
  if (after > max) {
    return {
      status: "needs_roster_move",
      playersAfter: after,
      rules: ["Art. XXIX §2(a)"],
      explanation: `Would have ${after} players; the in-season limit is ${max}. Someone has to be waived or traded.`,
    };
  }
  if (after < shortMin) {
    return {
      status: "needs_roster_move",
      playersAfter: after,
      rules: ["Art. XXIX §2(a)", "Art. XXIX §2(b)(i)"],
      explanation: `Would have ${after} players; the team must sign players to reach at least ${shortMin} right away and ${min} soon.`,
    };
  }
  if (after < min) {
    return {
      status: "short_for_now",
      playersAfter: after,
      rules: ["Art. XXIX §2(b)(i)"],
      explanation: `Would have ${after} players. Allowed for up to two weeks at a time and 28 days a season; then it needs ${min}.`,
    };
  }
  return {
    status: "legal",
    playersAfter: after,
    rules: [],
    explanation: `${after} players, within the in-season limits.`,
  };
}
