import { addDays, addMonths, capYearStart, later, readable } from "./dates";
import type { LeagueYear } from "./league";

/** The player's most recent contract signing. */
export interface Signing {
  /** ISO date the contract was signed. */
  date: string;
  /**
   * - `draft_rookie`: a Draft Rookie on a standard contract (§8(d)(i))
   * - `two_way`: a two-way contract (§8(d)(i))
   * - `free_agent`: a standard contract signed as a free agent (§8(d)(ii)–(iii))
   * - `two_way_conversion`: a two-way converted to standard; counts as a free-agent signing (§8(d)(ii))
   */
  kind: "draft_rookie" | "two_way" | "free_agent" | "two_way_conversion";
  /** This trade is the first trade of a sign-and-trade (§8(e)); §8(d)(ii) waits apply to the next one. */
  signAndTrade?: boolean;
  /** Re-signed with his prior team as a Qualifying or Early Qualifying Veteran Free Agent (§6(b)(1) or (3)). */
  birdRightsWithPriorTeam?: boolean;
  /** Team Salary was above the cap right after the signing. */
  teamOverCapAfterSigning?: boolean;
  /** First-season salary of the new contract. */
  firstYearSalary?: number;
  /** Salary for the last season of his prior contract. */
  priorSalary?: number;
  /** The new contract is the minimum salary with no bonuses of any kind. */
  minimumNoBonuses?: boolean;
}

/** The player's most recent extension or renegotiation. */
export interface Extension {
  /** ISO date signed. */
  date: string;
  /**
   * - `restricted`: covers five seasons, or has salary or raises above what an extend-and-trade
   *   may have (§8(f)(i)(A))
   * - `renegotiation` (§8(f)(i)(B))
   * - `designated_veteran`: a Designated Veteran Player Extension or Contract (§8(f)(ii))
   * - `ordinary`: any other extension; no wait
   */
  kind: "restricted" | "renegotiation" | "designated_veteran" | "ordinary";
}

export interface ContractFacts {
  /** This season could be the contract's last, counting options and ETOs either way (§8(c)). */
  couldEndThisSeason?: boolean;
  /** A one-year contract, not counting an option year (§8(b)). */
  oneYear?: boolean;
  /** Would be a Qualifying or Early Qualifying Veteran Free Agent when it ends (§8(b)). */
  wouldHaveBirdRights?: boolean;
  /** Gave up the right to consent to a trade when signing (§8(b); Art. II §3(h)). */
  waivedConsentRight?: boolean;
  twoWay?: boolean;
}

export interface EligibilityInput {
  /** ISO date of the proposed trade. */
  tradeDate: string;
  signing?: Signing;
  extension?: Extension;
  contract?: ContractFacts;
}

export type EligibilityStatus = "tradable" | "not_tradable" | "needs_consent" | "cant_tell";

export interface EligibilityVerdict {
  status: EligibilityStatus;
  /** First date the player can be traded, when a waiting period is the reason. */
  earliestDate?: string;
  rules: string[];
  explanation: string;
}

interface Block {
  rule: string;
  until?: string;
  text: string;
}

/**
 * When can this player be traded? Art. VII §8(b)–(d), (f).
 * Not covered here: salary matching (see checkSalaryMatching), the in-season freeze after the deadline,
 * aggregation timing (§6(j)(4)), and pick rules.
 */
export function checkTradeEligibility(
  input: EligibilityInput,
  league: LeagueYear,
): EligibilityVerdict {
  const { tradeDate, signing, extension, contract } = input;
  const blocks: Block[] = [];
  const unknowns: Block[] = [];

  if (signing) {
    if (signing.kind === "draft_rookie" || signing.kind === "two_way") {
      blocks.push({
        rule: "Art. VII §8(d)(i)",
        until: addDays(signing.date, 30),
        text: "a drafted rookie or two-way signing can't be traded for 30 days",
      });
    } else if (!signing.signAndTrade) {
      const year = capYearStart(signing.date);
      const threeMonths = addMonths(signing.date, 3);
      const bird = birdRaiseOverCap(signing);
      if (bird === "unknown") {
        unknowns.push({
          rule: "Art. VII §8(d)(iii)",
          until: later(threeMonths, `${year + 1}-01-15`),
          text: "a Bird re-signing may wait until Jan 15; the facts to tell are missing",
        });
      }
      blocks.push(
        bird === true
          ? {
              rule: "Art. VII §8(d)(iii)",
              until: later(threeMonths, `${year + 1}-01-15`),
              text: "a Bird re-signing over the cap with a raise of more than 20% waits for the later of three months or Jan 15",
            }
          : {
              rule: "Art. VII §8(d)(ii)",
              until: later(threeMonths, `${year}-12-15`),
              text: "a free agent waits for the later of three months or Dec 15",
            },
      );
    }
  }

  if (extension) {
    if (extension.kind === "restricted" || extension.kind === "renegotiation") {
      blocks.push({
        rule: "Art. VII §8(f)(i)",
        until: addMonths(extension.date, 6),
        text:
          extension.kind === "renegotiation"
            ? "a renegotiation waits six months"
            : "a five-season or larger extension waits six months",
      });
    } else if (extension.kind === "designated_veteran") {
      blocks.push({
        rule: "Art. VII §8(f)(ii)",
        until: addMonths(extension.date, 12),
        text: "a designated veteran extension waits one year",
      });
    }
  }

  if (contract?.couldEndThisSeason && tradeDate > league.tradeDeadline) {
    blocks.push({
      rule: "Art. VII §8(c)",
      text: `this could be the last season of his contract, and the ${readable(league.tradeDeadline)} deadline has passed`,
    });
  }

  const active = blocks.filter((b) => !b.until || tradeDate < b.until);
  if (active.length > 0) {
    const permanent = active.some((b) => !b.until);
    const earliestDate = permanent
      ? undefined
      : active.map((b) => b.until!).reduce((a, b) => later(a, b));
    return {
      status: "not_tradable",
      earliestDate,
      rules: active.map((b) => b.rule),
      explanation:
        `Can't be traded on ${readable(tradeDate)}: ${active.map((b) => b.text).join("; ")}.` +
        (earliestDate ? ` First eligible ${readable(earliestDate)}.` : " Not again this season."),
    };
  }

  const pending = unknowns.filter((b) => tradeDate < b.until!);
  if (pending.length > 0) {
    return {
      status: "cant_tell",
      rules: pending.map((b) => b.rule),
      explanation: `Can't tell for ${readable(tradeDate)}: ${pending.map((b) => b.text).join("; ")}.`,
    };
  }

  if (
    contract?.oneYear &&
    contract.wouldHaveBirdRights &&
    !contract.waivedConsentRight &&
    !contract.twoWay
  ) {
    return {
      status: "needs_consent",
      rules: ["Art. VII §8(b)"],
      explanation:
        "On a one-year deal and would have Bird rights when it ends, so he can veto the trade.",
    };
  }

  return {
    status: "tradable",
    rules: [],
    explanation: `No timing rule stops a trade on ${readable(tradeDate)}.`,
  };
}

/** §8(d)(iii) applies? `unknown` when a needed fact is missing. */
function birdRaiseOverCap(s: Signing): boolean | "unknown" {
  if (s.kind !== "free_agent" || !s.birdRightsWithPriorTeam) return false;
  if (s.minimumNoBonuses) return false;
  if (s.teamOverCapAfterSigning === undefined) return "unknown";
  if (!s.teamOverCapAfterSigning) return false;
  if (s.firstYearSalary === undefined || s.priorSalary === undefined) return "unknown";
  return s.firstYearSalary > 1.2 * s.priorSalary;
}
