import type { LeagueYear } from "./league";
import { capPosition, isRepeater, taxBill, type CapPosition } from "./tax";
import type { Season } from "./types";

// ---------- T6. Lines in later seasons: Art. VII §2(a)(1), (4)(i)–(iii), (6) ----------

export interface ProjectedLeagueYear extends LeagueYear {
  /** False for the season the league has published; true for every later one. */
  projected: boolean;
  /** Past 2029-30, the agreement's last season: the formula may change. */
  beyondAgreement: boolean;
}

const LAST_AGREEMENT_SEASON = 2029;
const MAX_GROWTH = 0.1; // §2(a)(6): no line rises more than 110% of the prior year's.
const MINIMUM_SHARE = 0.9; // §2(a)(4)(i)
const TAX_SHARE = 1.215; // §2(a)(4)(ii)

const thousand = (n: number) => Math.round(n / 1000) * 1000;
const seasonAfter = (s: Season): Season => {
  const y = Number(s.slice(0, 4)) + 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}` as Season;
};

/**
 * The published season, then `years` more with lines grown from it. `growth` is the cap's yearly
 * rise (0.05 = 5%), held between 0 and 10%. Aprons move in step with the cap (§2(a)(4)(iii)).
 */
export function projectLeagueYears(
  base: LeagueYear,
  growth: number,
  years: number,
): ProjectedLeagueYear[] {
  const g = Math.min(MAX_GROWTH, Math.max(0, growth));
  const out: ProjectedLeagueYear[] = [
    {
      ...base,
      projected: false,
      beyondAgreement: Number(base.season.slice(0, 4)) > LAST_AGREEMENT_SEASON,
    },
  ];
  for (let i = 1; i <= years; i++) {
    const prev = out[i - 1]!;
    const cap = thousand(prev.salaryCap * (1 + g));
    const season = seasonAfter(prev.season);
    out.push({
      season,
      salaryCap: cap,
      minimumTeamSalary: thousand(cap * MINIMUM_SHARE),
      taxLevel: thousand(cap * TAX_SHARE),
      firstApron: thousand((base.firstApron * cap) / base.salaryCap),
      secondApron: thousand((base.secondApron * cap) / base.salaryCap),
      salaryCap2023_24: base.salaryCap2023_24,
      tradeDeadline: "", // not published for future seasons
      projected: true,
      beyondAgreement: Number(season.slice(0, 4)) > LAST_AGREEMENT_SEASON,
    });
  }
  return out;
}

// ---------- T7. Cap outlook ----------

export interface OutlookRow {
  season: Season;
  teamSalary: number;
  position: CapPosition;
  /** The tax if the season ended at this salary (T3). */
  tax: number;
  /** Charged the repeater rates (T4). False when the history can't say. */
  repeater: boolean;
  projected: boolean;
}

/** Season → whether the team was over the tax. */
export type TaxHistory = Partial<Record<Season, boolean>>;

/**
 * Each season's salary against that season's lines, in order. Seasons without lines are skipped.
 * `history` is the seasons before; each one here then counts toward the next one's repeater rate.
 */
export function capOutlook(
  payroll: { season: Season; teamSalary: number }[],
  years: (LeagueYear & { projected?: boolean })[],
  history: TaxHistory = {},
): OutlookRow[] {
  const over: TaxHistory = { ...history };
  const bySeason = new Map(years.map((y) => [y.season, y]));
  return payroll.flatMap(({ season, teamSalary }) => {
    const league = bySeason.get(season);
    if (!league) return [];
    const repeater = isRepeater(over, season) === true;
    over[season] = teamSalary > league.taxLevel;
    return [
      {
        season,
        teamSalary,
        position: capPosition({ teamSalary }, league),
        tax: taxBill({ taxSalary: teamSalary, repeater }, league).amount,
        repeater,
        projected: league.projected ?? false,
      },
    ];
  });
}
