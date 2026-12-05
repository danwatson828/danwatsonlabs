import type { LeagueYear } from "./league";

/**
 * Limits on one contract: first-season max (Art. II §7(a)) and minimum (Art. II §6(a),
 * Exhibit C), raises (Art. VII §5(a)(1)–(2)) and length (Art. IX §1). docs/cba/contracts.md.
 *
 * Not modeled: bonuses, minimums after the first season, extensions and renegotiations,
 * and the 5% rule for Bird players signed with an exception.
 */

/** Exhibit C, Year 1 column: baseline minimum by Years of Service (0–10+), 2022-23 dollars. */
const BASELINE_MINIMUM = [
  1_017_781, 1_637_966, 1_836_090, 1_902_133, 1_968_175, 2_133_278, 2_298_385, 2_463_490, 2_628_597,
  2_641_682, 2_905_851,
];

/**
 * Salary caps from 2022-23 on, NBA releases. Art. I (jj) grows the minimum scale by each
 * year's cap increase; rounding each year to the dollar matches the published 2026-27 scale.
 */
const CAP_BY_SEASON: Record<string, number> = {
  "2022-23": 123_655_000,
  "2023-24": 136_021_000,
  "2024-25": 140_588_000,
  "2025-26": 154_647_000,
  "2026-27": 164_961_000,
};

export function minimumSalary(yearsOfService: number, league: LeagueYear): number {
  const seasons = Object.keys(CAP_BY_SEASON).sort();
  const end = seasons.indexOf(league.season);
  if (end < 0) throw new Error(`No cap history for ${league.season}`);
  let amount = BASELINE_MINIMUM[Math.min(Math.max(0, Math.floor(yearsOfService)), 10)]!;
  for (let i = 1; i <= end; i++) {
    amount = Math.round((amount * CAP_BY_SEASON[seasons[i]!]!) / CAP_BY_SEASON[seasons[i - 1]!]!);
  }
  return amount;
}

/** "fifth_year": Higher Max Criteria met, under 7 YOS. "designated_veteran": 8–9 YOS, criteria met. */
export type HigherMax = "fifth_year" | "designated_veteran";

export interface MaxSalary {
  amount: number;
  basis: string;
  rule: string;
}

export function maxSalary(
  p: { yearsOfService: number; priorSalary?: number; higherMax?: HigherMax },
  league: LeagueYear,
): MaxSalary {
  const yos = p.yearsOfService;
  let pct = yos >= 10 ? 35 : yos >= 7 ? 30 : 25;
  let rule = yos >= 10 ? "Art. II §7(a)(iii)" : yos >= 7 ? "Art. II §7(a)(ii)" : "Art. II §7(a)(i)";
  if (p.higherMax === "fifth_year" && yos < 7) pct = 30;
  if (p.higherMax === "designated_veteran" && (yos === 8 || yos === 9)) pct = 35;
  if (p.higherMax && pct !== (yos >= 10 ? 35 : yos >= 7 ? 30 : 25)) rule += ", Higher Max";
  const ofCap = Math.round((pct / 100) * league.salaryCap);
  const prior = p.priorSalary ? Math.round(1.05 * p.priorSalary) : 0;
  return prior > ofCap
    ? { amount: prior, basis: "105% of prior salary", rule }
    : { amount: ofCap, basis: `${pct}% of the cap`, rule };
}

/** "full": Qualifying Veteran FA re-signing; "early": Early Qualifying. Both with his prior team. */
export type BirdStatus = "full" | "early" | "none";

export interface ContractInput {
  yearsOfService: number;
  /** Base salary for each season, first season first. Option years included. */
  salaries: number[];
  bird?: BirdStatus;
  priorSalary?: number;
  higherMax?: HigherMax;
}

export interface ContractProblem {
  rule: string;
  message: string;
}

export interface ContractVerdict {
  ok: boolean;
  problems: ContractProblem[];
  maxFirstYear: number;
  minFirstYear: number;
  raisePercent: 5 | 8;
  maxSeasons: 4 | 5;
}

const $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function checkContract(c: ContractInput, league: LeagueYear): ContractVerdict {
  const bird = c.bird ?? "none";
  const max = maxSalary(c, league);
  const min = minimumSalary(c.yearsOfService, league);
  const raisePercent = bird === "none" ? 5 : 8;
  const maxSeasons = bird === "full" ? 5 : 4;
  const problems: ContractProblem[] = [];
  const first = c.salaries[0] ?? 0;

  if (c.salaries.length > maxSeasons)
    problems.push({
      rule: "Art. IX §1",
      message: `${c.salaries.length} seasons; the limit is ${maxSeasons}.`,
    });
  if (first > max.amount)
    problems.push({
      rule: "Art. II §7(a)",
      message: `First season ${$(first)} is above the ${$(max.amount)} max (${max.basis}).`,
    });
  if (first < min)
    problems.push({
      rule: "Art. II §6(a)",
      message: `First season ${$(first)} is below the ${$(min)} minimum for ${c.yearsOfService} Years of Service.`,
    });
  const step = (raisePercent / 100) * first;
  c.salaries.slice(1).forEach((s, i) => {
    const change = s - c.salaries[i]!;
    if (Math.abs(change) > step + 0.5)
      problems.push({
        rule: raisePercent === 8 ? "Art. VII §5(a)(2)" : "Art. VII §5(a)(1)",
        message: `Season ${i + 2} ${change > 0 ? "rises" : "falls"} ${$(Math.abs(change))}; the limit is ${raisePercent}% of the first season, ${$(step)}.`,
      });
  });

  return {
    ok: problems.length === 0,
    problems,
    maxFirstYear: max.amount,
    minFirstYear: min,
    raisePercent,
    maxSeasons,
  };
}
