import type { LeagueYear } from "./league";
import type { Season } from "./types";

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

// ---------- T1. Where a team sits: Art. VII §2(a), §2(c), §2(e)(1) ----------

export interface CapPositionInput {
  teamSalary: number;
  /** Apron Team Salary, if known; otherwise Team Salary is used for the aprons. */
  apronSalary?: number;
}

export interface CapPosition {
  underMinimum: number;
  underCap: number;
  overCap: number;
  underTax: number;
  overTax: number;
  underFirstApron: number;
  overFirstApron: number;
  underSecondApron: number;
  overSecondApron: number;
  /** The one line that matters most, in plain words. */
  headline: string;
}

export function capPosition(input: CapPositionInput, league: LeagueYear): CapPosition {
  const ts = input.teamSalary;
  const apron = input.apronSalary ?? ts;
  const gap = (line: number, value: number) =>
    [Math.max(0, line - value), Math.max(0, value - line)] as const;
  const [underMinimum] = gap(league.minimumTeamSalary, ts);
  const [underCap, overCap] = gap(league.salaryCap, ts);
  const [underTax, overTax] = gap(league.taxLevel, ts);
  const [underFirstApron, overFirstApron] = gap(league.firstApron, apron);
  const [underSecondApron, overSecondApron] = gap(league.secondApron, apron);

  const headline =
    overSecondApron > 0
      ? `${usd(overSecondApron)} over the second apron`
      : overFirstApron > 0
        ? `${usd(overFirstApron)} over the first apron`
        : overTax > 0
          ? `${usd(overTax)} over the tax`
          : overCap > 0
            ? `${usd(underTax)} under the tax`
            : underMinimum > 0
              ? `${usd(underMinimum)} under the salary floor`
              : `${usd(underCap)} in cap room`;

  return {
    underMinimum,
    underCap,
    overCap,
    underTax,
    overTax,
    underFirstApron,
    overFirstApron,
    underSecondApron,
    overSecondApron,
    headline,
  };
}

// ---------- T2–T5. Luxury tax: Art. VII §2(d) ----------

/** Tax Bracket Amount: $5M × cap ÷ 2023-24 cap (§2(d)(1)). Not rounded; see cap-and-tax.md. */
export function taxBracket(league: LeagueYear): number {
  return (5_000_000 * league.salaryCap) / league.salaryCap2023_24;
}

/** Rates from the 2025-26 Salary Cap Year on (§2(d)(2)). */
const STANDARD = [1.0, 1.25, 3.5, 4.75];
const REPEATER = [3.0, 3.25, 5.5, 6.75];

export interface TaxBillInput {
  /** Tax Team Salary (§2(d)(1)(i)); cap hits are an approximation. */
  taxSalary: number;
  repeater?: boolean;
}

export interface TaxBill {
  amount: number;
  overTax: number;
  brackets: { from: number; to: number; rate: number; tax: number }[];
  /** Always true before the last regular-season game, when Tax Team Salary is fixed. */
  estimate: boolean;
  rules: string[];
  explanation: string;
}

export function taxBill(input: TaxBillInput, league: LeagueYear): TaxBill {
  const width = taxBracket(league);
  const rates = input.repeater ? REPEATER : STANDARD;
  const overTax = Math.max(0, input.taxSalary - league.taxLevel);
  const brackets: TaxBill["brackets"] = [];
  for (let i = 0, from = 0; from < overTax; i++, from += width) {
    const to = Math.min(overTax, from + width);
    const rate =
      i < rates.length ? rates[i]! : rates[rates.length - 1]! + 0.5 * (i - rates.length + 1);
    brackets.push({ from, to, rate, tax: (to - from) * rate });
  }
  const amount = brackets.reduce((a, b) => a + b.tax, 0);
  return {
    amount,
    overTax,
    brackets,
    estimate: true,
    rules: ["Art. VII §2(d)(2)", "Art. VII §2(d)(1)(i)"],
    explanation:
      overTax === 0
        ? "Under the tax level: no tax."
        : `${usd(overTax)} over the tax at ${input.repeater ? "repeater" : "standard"} rates: about ${usd(amount)} if the season ended today. The bill is set at the start of the last regular-season game.`,
  };
}

/**
 * Repeater if Tax Team Salary was over the tax level in three or more of the four previous seasons
 * (§2(d)(2)). `history` maps season → was over the tax. Returns "cant_tell" if missing seasons decide it.
 */
export function isRepeater(
  history: Partial<Record<Season, boolean>>,
  season: Season,
): boolean | "cant_tell" {
  const start = Number(season.slice(0, 4));
  const prior = [1, 2, 3, 4].map((k) => {
    const y = start - k;
    return history[`${y}-${String((y + 1) % 100).padStart(2, "0")}` as Season];
  });
  const over = prior.filter((v) => v === true).length;
  const missing = prior.filter((v) => v === undefined).length;
  if (over >= 3) return true;
  if (over + missing < 3) return false;
  return "cant_tell";
}
