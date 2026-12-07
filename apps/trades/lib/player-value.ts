import "server-only";
import {
  CAP_BY_SEASON,
  LEAGUE_2026_27 as L,
  maxSalary,
  minimumSalary,
  projectLeagueYears,
} from "@dwl/cba-rules";
import { nameKey, projectAhead } from "@dwl/player-model";
import { fitMarketValue } from "@dwl/player-model/market";
import contracts from "../../../data/nba/contracts.json";
import years from "../../../data/nba/contract_years.json";
import { AGE_CURVE, historyOf, PLAYER_ROWS, seasonLabel, TARGET_SEASON } from "@/lib/players";

/**
 * Salary against value, season by season (docs/prd/front-office-workflows.md). The app only
 * joins data and calls the models; the math lives in packages/player-model and cba-rules.
 */

export const CONTRACT_YEARS_SOURCE = {
  name: "gabriel1200/site_Data, from Spotrac and RealGM",
  url: years.sourceUrl,
  asOf: years.asOf,
};

/** Cap growth assumed for later seasons: the average yearly rise over the last three caps. */
const caps = Object.keys(CAP_BY_SEASON)
  .sort()
  .map((s) => CAP_BY_SEASON[s]!);
export const CAP_GROWTH = (caps.at(-1)! / caps.at(-4)!) ** (1 / 3) - 1;
const SEASONS_AHEAD = 5;
export const LEAGUE_YEARS = projectLeagueYears(L, CAP_GROWTH, SEASONS_AHEAD - 1);

type Status = "guaranteed" | "player" | "team" | "nonGuaranteed";
interface YearsRow {
  name: string;
  team: string;
  years: { season: string; salary: number; status: Status }[];
  freeAgency: { season: string; type: string } | null;
}

const salaryByName = new Map<string, { team: string; salary: number }>();
for (const t of contracts.teams)
  for (const p of t.players)
    if (p.standard && p.salary)
      salaryByName.set(nameKey(p.name), { team: t.team, salary: p.salary });

const yearsByName = new Map<string, YearsRow>();
for (const p of years.players as YearsRow[])
  if (p.years.length) yearsByName.set(nameKey(p.name), p);

/** Every player with a projection and a 2026-27 salary: the points the market line is fitted on. */
export const MARKET_POINTS = PLAYER_ROWS.flatMap((r) => {
  const s = salaryByName.get(nameKey(r.name));
  return s ? [{ id: r.id, name: r.name, gameScore: r.gameScore, salary: s.salary }] : [];
});
/** The salary bounds the market line works between, from the CBA (Art. II §6, Art. II §7). */
export const MARKET_BOUNDS = {
  minimumSalary: minimumSalary(0, L),
  minimumCeiling: minimumSalary(10, L),
  maximumSalary: maxSalary({ yearsOfService: 10 }, L).amount,
};

/** Market value: what a projected Game Score draws in salary this season (market.ts). */
export const MARKET = fitMarketValue(MARKET_POINTS, MARKET_BOUNDS);

export interface ValueSeason {
  season: string;
  age?: number;
  gameScore: number;
  /** Market value in that season's dollars (grown with the projected cap). */
  value: number;
  /** Salary, if under contract that season. */
  salary?: number;
  status?: Status;
  surplus?: number;
  projectedCap: boolean;
}

export interface PlayerValue {
  team?: string;
  salaryNow?: number;
  seasons: ValueSeason[];
  freeAgency?: { season: string; type: string };
  /** Value minus salary, summed over the seasons he's under contract. */
  contractSurplus?: number;
  /** Whether later seasons came from the contract-years source. */
  hasContractYears: boolean;
}

export function playerValue(id: number): PlayerValue | undefined {
  const row = PLAYER_ROWS.find((r) => r.id === id);
  const history = historyOf(id);
  if (!row || !history) return undefined;
  const key = nameKey(row.name);
  const now = salaryByName.get(key);
  const later = yearsByName.get(key);
  // Trust the later seasons only if both sources put him on the same team.
  const yrs = later && (!now || later.team === now.team) ? later : undefined;

  const ahead = projectAhead(
    { season: TARGET_SEASON, gameScore: row.gameScore, mpg: row.mpg },
    history.ageLastSeason,
    AGE_CURVE,
    SEASONS_AHEAD,
  );
  const seasons: ValueSeason[] = ahead.map((a, i) => {
    const label = seasonLabel(a.season);
    const league = LEAGUE_YEARS[i]!;
    const value = Math.round((MARKET.at(a.gameScore) * league.salaryCap) / L.salaryCap);
    const fromYears = yrs?.years.find((y) => y.season === label);
    const salary = i === 0 ? (now?.salary ?? fromYears?.salary) : fromYears?.salary;
    return {
      season: label,
      age: a.age,
      gameScore: a.gameScore,
      value,
      salary,
      status: fromYears?.status ?? (salary ? "guaranteed" : undefined),
      surplus: salary === undefined ? undefined : value - salary,
      projectedCap: league.projected,
    };
  });
  const under = seasons.filter((s) => s.surplus !== undefined);
  return {
    team: now?.team ?? yrs?.team,
    salaryNow: now?.salary,
    seasons,
    freeAgency: yrs?.freeAgency ?? undefined,
    contractSurplus: under.length ? under.reduce((a, s) => a + s.surplus!, 0) : undefined,
    hasContractYears: !!yrs,
  };
}
