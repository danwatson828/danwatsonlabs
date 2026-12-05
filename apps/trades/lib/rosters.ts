import { capPosition, LEAGUE_2026_27 as L } from "@dwl/cba-rules";
import data from "../../../data/nba/contracts.json";

/**
 * Real 2026-27 rosters and salaries (data/nba/contracts.json; source in
 * docs/data/contracts-source.md). One season only, no dead money or cap holds, so totals are
 * rostered salaries, not CBA Team Salary.
 */
export interface RosterPlayer {
  espnId: string;
  name: string;
  birthDate: string | null;
  position: string;
  salary: number | null;
  standard: boolean;
}

interface TeamRow {
  team: string;
  players: RosterPlayer[];
  standardCount: number;
  salaryTotal: number;
}

export const CONTRACTS_SOURCE = {
  name: "ruhickson/nba-sponsorships (MIT), from Basketball-Reference and ESPN",
  url: data.sourceUrl,
  asOf: data.asOf,
};

const ROWS = data.teams as TeamRow[];

export function rosterOf(code: string) {
  const row = ROWS.find((t) => t.team === code);
  if (!row) return undefined;
  return { ...row, position: capPosition({ teamSalary: row.salaryTotal }, L) };
}

export function leagueSummary() {
  return ROWS.map((r) => ({
    code: r.team,
    salaryTotal: r.salaryTotal,
    position: capPosition({ teamSalary: r.salaryTotal }, L),
  }));
}

/** Age on Feb 1 of the season, the usual NBA convention. */
export function ageOf(birthDate: string | null): number | undefined {
  if (!birthDate) return undefined;
  const b = new Date(`${birthDate}T00:00:00Z`);
  const ref = new Date("2027-02-01T00:00:00Z");
  let age = ref.getUTCFullYear() - b.getUTCFullYear();
  if (
    ref.getUTCMonth() < b.getUTCMonth() ||
    (ref.getUTCMonth() === b.getUTCMonth() && ref.getUTCDate() < b.getUTCDate())
  )
    age--;
  return age;
}
