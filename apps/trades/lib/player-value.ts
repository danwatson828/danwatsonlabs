import "server-only";
import {
  CAP_BY_SEASON,
  LEAGUE_2026_27 as L,
  maxSalary,
  minimumSalary,
  projectLeagueYears,
} from "@dwl/cba-rules";
import { nameKey, projectAhead, sameName } from "@dwl/player-model";
import { updatedAhead } from "@dwl/player-model/fit";
import { fitMarketValue } from "@dwl/player-model/market";
import contracts from "../../../data/nba/contracts.json";
import years from "../../../data/nba/contract_years.json";
import { profileOf } from "@/lib/profiles";
import { seasonSoFar } from "@/lib/so-far";
import { AGE_CURVE, historyOf, PLAYER_ROWS, seasonLabel, TARGET_SEASON } from "@/lib/players";

/**
 * Salary against value, season by season (docs/prd/front-office-workflows.md). The app only
 * joins data and calls the models; the math lives in packages/player-model and cba-rules.
 */

export const CONTRACT_YEARS_SOURCE = {
  name: "Spotrac and RealGM, collected by gabriel1200",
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

const YEARS = (years.players as YearsRow[]).filter((p) => p.years.length);
const ROSTERED = contracts.teams.flatMap((t) =>
  t.players
    .filter((p) => p.standard && p.salary)
    .map((p) => ({ name: p.name, team: t.team, salary: p.salary! })),
);

/** A row by name: the exact name first, then another spelling of it ("Nic" / "Nicolas"). */
const byName = <T extends { name: string; team: string }>(rows: T[]) => {
  const exact = new Map(rows.map((r) => [nameKey(r.name), r]));
  return (name: string, team?: string) =>
    exact.get(nameKey(name)) ??
    rows.find((r) => (!team || r.team === team) && sameName(r.name, name));
};
const yearsOf = byName(YEARS);
const rosterOf = byName(ROSTERED);

/**
 * His contract, from the same place the team books get it (league.ts): the contract-years source,
 * then the roster file for anyone it misses. The roster file alone is out of date for players who
 * were waived and signed again: it still had Bradley Beal at the $25.8M his old team owes him.
 */
function contractOf(name: string): { team: string; now?: number; years?: YearsRow } | undefined {
  const roster = rosterOf(name);
  const row = yearsOf(name, roster?.team);
  if (row)
    return {
      team: row.team,
      now: row.years.find((y) => y.season === L.season)?.salary,
      years: row,
    };
  return roster && { team: roster.team, now: roster.salary };
}

/** Every player with a projection and a 2026-27 salary: the points the market line is fitted on. */
export const MARKET_POINTS = PLAYER_ROWS.flatMap((r) => {
  const salary = contractOf(r.name)?.now;
  return salary ? [{ id: r.id, name: r.name, gameScore: r.gameScore, salary }] : [];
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
  const deal = contractOf(row.name);

  const ahead = projectAhead(
    { season: TARGET_SEASON, gameScore: row.gameScore, mpg: row.mpg },
    history.ageLastSeason,
    AGE_CURVE,
    SEASONS_AHEAD,
  );
  // What he's shown this season counts too: in full now, and by 70% in later seasons.
  const scores = updatedAhead(
    ahead.map((a) => a.gameScore),
    seasonSoFar(profileOf(id)),
  );
  const seasons: ValueSeason[] = ahead.map((a, i) => {
    const label = seasonLabel(a.season);
    const league = LEAGUE_YEARS[i]!;
    const value = Math.round((MARKET.at(scores[i]!) * league.salaryCap) / L.salaryCap);
    const fromYears = deal?.years?.years.find((y) => y.season === label);
    const salary = i === 0 ? deal?.now : fromYears?.salary;
    return {
      season: label,
      age: a.age,
      gameScore: scores[i]!,
      value,
      salary,
      status: fromYears?.status ?? (salary ? "guaranteed" : undefined),
      surplus: salary === undefined ? undefined : value - salary,
      projectedCap: league.projected,
    };
  });
  const under = seasons.filter((s) => s.surplus !== undefined);
  return {
    team: deal?.team,
    salaryNow: deal?.now,
    seasons,
    freeAgency: deal?.years?.freeAgency ?? undefined,
    contractSurplus: under.length ? under.reduce((a, s) => a + s.surplus!, 0) : undefined,
    hasContractYears: !!deal?.years,
  };
}
