import {
  checkTradeEligibility,
  type ContractFacts,
  type EligibilityVerdict,
  type Extension,
  type Signing,
} from "./eligibility";
import type { LeagueYear } from "./league";
import {
  checkSalaryMatching,
  type MatchingMethod,
  type MatchingVerdict,
  type VerdictStatus,
} from "./matching";
import {
  checkAggregation,
  checkCash,
  checkRoster,
  type CashVerdict,
  type LimitVerdict,
  type RosterVerdict,
} from "./team-limits";

// ---------- Hard caps: Art. VII §2(e)(2)(i), §2(e)(4) ----------

export type Apron = "first" | "second";

export interface HardCapInput {
  /** Apron the team is already hard-capped at this season from earlier transactions. */
  hardCappedAt?: Apron;
  apronSalaryAfter: number;
  /** Matching method this trade uses (from checkSalaryMatching). */
  method: MatchingMethod;
  outgoingCount: number;
  payingCash?: boolean;
}

export interface HardCapVerdict extends LimitVerdict {
  /** Apron the team is hard-capped at for the rest of the season after this trade. */
  hardCapAfter?: Apron;
}

const tighter = (a?: Apron, b?: Apron): Apron | undefined =>
  a === "first" || b === "first" ? "first" : (a ?? b);

/**
 * A team that does a transaction in the restrictions table can't have Apron Team Salary above that
 * row's apron for the rest of the season (§2(e)(2)(i)). Trade rows: E expanded exception (first),
 * H aggregated exception (second), I paying cash (second). A standard exception used in the same
 * trade (row F applies only to later use) and cap room trigger nothing.
 */
export function checkHardCap(input: HardCapInput, league: LeagueYear): HardCapVerdict {
  let triggered: Apron | undefined;
  const rows: string[] = [];
  if (input.method === "expanded") {
    triggered = tighter(triggered, "first");
    rows.push("Art. VII §2(e)(4) row E");
  }
  if (input.method === "aggregated" && input.outgoingCount >= 2) {
    triggered = tighter(triggered, "second");
    rows.push("Art. VII §2(e)(4) row H");
  }
  if (input.payingCash) {
    triggered = tighter(triggered, "second");
    rows.push("Art. VII §2(e)(4) row I");
  }
  const hardCapAfter = tighter(input.hardCappedAt, triggered);
  const level =
    hardCapAfter === "first"
      ? league.firstApron
      : hardCapAfter === "second"
        ? league.secondApron
        : undefined;

  if (level !== undefined && input.apronSalaryAfter > level) {
    return {
      status: "not_legal",
      hardCapAfter,
      rules: ["Art. VII §2(e)(2)(i)", ...rows],
      explanation: `Hard-capped at the ${hardCapAfter} apron ($${level.toLocaleString("en-US")}), but Apron Team Salary after the trade would be $${input.apronSalaryAfter.toLocaleString("en-US")}.`,
    };
  }
  return {
    status: "legal",
    hardCapAfter,
    rules: rows,
    explanation: hardCapAfter
      ? `Stays under its hard cap at the ${hardCapAfter} apron for the rest of the season.`
      : "No hard cap applies.",
  };
}

// ---------- The whole trade ----------

export interface TradedPlayer {
  name: string;
  /** This season's salary for matching (unprotected salary already removed where §6(j)(6) applies). */
  salary: number;
  signing?: Signing;
  extension?: Extension;
  contract?: ContractFacts;
  acquiredViaExceptionOn?: string;
  minimumTradedPlayer?: boolean;
}

export interface TradeTeam {
  team: string;
  teamSalaryBefore: number;
  apronSalaryAfter: number;
  usedTaxpayerMle?: boolean;
  hardCappedAt?: Apron;
  phase: "regular_season" | "offseason";
  rosterBefore: number;
  twoWayOnLists?: number;
  outgoing: TradedPlayer[];
  incoming: { name: string; salary: number }[];
  cash?: { paidSoFar?: number; receivedSoFar?: number; paying?: number; receiving?: number };
}

export interface TradeInput {
  tradeDate: string;
  teams: TradeTeam[];
}

export type TeamStatus =
  "legal" | "not_legal" | "needs_consent" | "needs_roster_move" | "cant_tell";

export interface TeamVerdict {
  team: string;
  status: TeamStatus;
  /** One plain sentence per problem, worst first. */
  reasons: string[];
  rules: string[];
  matching: MatchingVerdict;
  players: { name: string; verdict: EligibilityVerdict }[];
  aggregation: LimitVerdict;
  cash: CashVerdict;
  roster: RosterVerdict;
  hardCap: HardCapVerdict;
  hardCapAfter?: Apron;
}

const RANK: Record<TeamStatus, number> = {
  not_legal: 4,
  needs_consent: 3,
  needs_roster_move: 2,
  cant_tell: 1,
  legal: 0,
};

const fromVerdict = (s: VerdictStatus): TeamStatus => s;

/** Runs every trade check for each team. Who sends whom where is the caller's job. */
export function checkTrade(input: TradeInput, league: LeagueYear): TeamVerdict[] {
  return input.teams.map((t) => {
    const sum = (xs: { salary: number }[]) => xs.reduce((a, b) => a + b.salary, 0);
    const matching = checkSalaryMatching(
      {
        outgoing: t.outgoing.map((p) => p.salary),
        incoming: sum(t.incoming),
        teamSalaryBefore: t.teamSalaryBefore,
        apronSalaryAfter: t.apronSalaryAfter,
        usedTaxpayerMle: t.usedTaxpayerMle,
      },
      league,
    );
    const players = t.outgoing.map((p) => ({
      name: p.name,
      verdict: checkTradeEligibility(
        {
          tradeDate: input.tradeDate,
          signing: p.signing,
          extension: p.extension,
          contract: p.contract,
        },
        league,
      ),
    }));
    const aggregation = checkAggregation(
      {
        tradeDate: input.tradeDate,
        method: matching.method,
        incomingCount: t.incoming.length,
        outgoing: t.outgoing,
      },
      league,
    );
    const cash = checkCash({ ...t.cash, apronSalaryAfter: t.apronSalaryAfter }, league);
    const roster = checkRoster({
      phase: t.phase,
      playersBefore: t.rosterBefore,
      playersIn: t.incoming.length,
      playersOut: t.outgoing.length,
      twoWayOnLists: t.twoWayOnLists,
    });
    const hardCap = checkHardCap(
      {
        hardCappedAt: t.hardCappedAt,
        apronSalaryAfter: t.apronSalaryAfter,
        method: matching.method,
        outgoingCount: t.outgoing.length,
        payingCash: (t.cash?.paying ?? 0) > 0,
      },
      league,
    );

    const parts: { status: TeamStatus; text: string; rules: string[] }[] = [
      { status: fromVerdict(matching.status), text: matching.explanation, rules: matching.rules },
      ...players.map(({ name, verdict }) => ({
        status: (verdict.status === "tradable"
          ? "legal"
          : verdict.status === "not_tradable"
            ? "not_legal"
            : verdict.status) as TeamStatus,
        text: `${name}: ${verdict.explanation}`,
        rules: verdict.rules,
      })),
      {
        status: fromVerdict(aggregation.status),
        text: aggregation.explanation,
        rules: aggregation.rules,
      },
      { status: fromVerdict(cash.status), text: cash.explanation, rules: cash.rules },
      {
        status: roster.status === "needs_roster_move" ? "needs_roster_move" : "legal",
        text: roster.explanation,
        rules: roster.rules,
      },
      { status: fromVerdict(hardCap.status), text: hardCap.explanation, rules: hardCap.rules },
    ];
    const problems = parts
      .filter((p) => p.status !== "legal")
      .sort((a, b) => RANK[b.status] - RANK[a.status]);
    const status = problems[0]?.status ?? "legal";

    return {
      team: t.team,
      status,
      reasons: problems.map((p) => p.text),
      rules: [...new Set(problems.flatMap((p) => p.rules))],
      matching,
      players,
      aggregation,
      cash,
      roster,
      hardCap,
      hardCapAfter: hardCap.hardCapAfter,
    };
  });
}
