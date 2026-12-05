import { type BirdStatus, maxSalary, minimumSalary } from "./contracts";
import type { LeagueYear } from "./league";

/**
 * Re-signing a team's own free agent: Art. VII §6(b)(1)–(3) (Bird, Non-Bird, Early Bird), with
 * raises from §5(a) and length from Art. IX §1. Cap holds: Art. VII §4(d)(1)–(3), (5).
 * docs/cba/free-agency-and-extensions.md.
 *
 * Salaries are base salary; bonuses aren't modeled. The Non-Bird qualifying-offer option
 * (§6(b)(2)(iii)), the minimum-salary cap hold (§4(d)(4)) and the rookie-scale limit
 * (§4(d)(6)) aren't modeled.
 */

export interface FreeAgent {
  /** "full": Qualifying Veteran FA; "early": Early Qualifying; "none": Non-Qualifying. */
  bird: BirdStatus;
  /** Salary in the last season of his prior contract. */
  priorSalary: number;
  yearsOfService: number;
  /** Average Player Salary for the prior season (Early Bird only, §6(b)(3)(i)(B)). */
  averageSalaryPriorYear?: number;
  /** Coming off the second option year of a rookie-scale contract (§4(d)(1)(ii)). */
  afterRookieScale?: boolean;
}

export interface ResignLimits {
  maxFirstYear: number;
  raisePercent: 5 | 8;
  maxSeasons: 4 | 5;
  minSeasons: 1 | 2;
  rule: string;
  note?: string;
}

export function resignOwnFreeAgent(p: FreeAgent, league: LeagueYear): ResignLimits {
  const max = maxSalary({ yearsOfService: p.yearsOfService, priorSalary: p.priorSalary }, league);
  const cap = (n: number) => Math.min(Math.round(n), max.amount);

  if (p.bird === "full")
    return {
      maxFirstYear: max.amount,
      raisePercent: 8,
      maxSeasons: 5,
      minSeasons: 1,
      rule: "Art. VII §6(b)(1)",
    };

  if (p.bird === "early") {
    const avg = p.averageSalaryPriorYear;
    return {
      maxFirstYear: cap(Math.max(1.75 * p.priorSalary, avg ? 1.05 * avg : 0)),
      raisePercent: 8,
      maxSeasons: 4,
      minSeasons: 2,
      rule: "Art. VII §6(b)(3)",
      note: avg
        ? undefined
        : "Without last season's average salary, this is 175% of his salary; 105% of the average could be higher.",
    };
  }

  return {
    maxFirstYear: cap(Math.max(1.2 * p.priorSalary, 1.2 * minimumSalary(p.yearsOfService, league))),
    raisePercent: 5,
    maxSeasons: 4,
    minSeasons: 1,
    rule: "Art. VII §6(b)(2)",
  };
}

/**
 * What an unsigned free agent counts against his old team's cap until he signs or is renounced
 * (§4(d)). `estimatedAverageSalary` is the prior season's Estimated Average Player Salary.
 */
export function capHold(p: FreeAgent, estimatedAverageSalary: number, league: LeagueYear): number {
  const above = p.priorSalary >= estimatedAverageSalary;
  const pct =
    p.bird === "full"
      ? p.afterRookieScale
        ? above
          ? 2.5
          : 3
        : above
          ? 1.5
          : 1.9
      : p.bird === "early"
        ? 1.3
        : 1.2;
  const max = maxSalary({ yearsOfService: p.yearsOfService, priorSalary: p.priorSalary }, league);
  return Math.min(Math.round(pct * p.priorSalary), max.amount);
}
