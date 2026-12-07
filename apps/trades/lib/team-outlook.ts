import "server-only";
import {
  capOutlook,
  LEAGUE_2026_27 as L,
  projectLeagueYears,
  recentCapGrowth,
  type OutlookRow,
  type ProjectedLeagueYear,
} from "@dwl/cba-rules";
import years from "../../../data/nba/contract_years.json";

/**
 * A team's committed salary by season (docs/prd/front-office-workflows.md, "cap outlook").
 * Every season, this one included, comes from the contract-years source so the sheet adds up
 * on its own terms. Lines for later seasons are projected (cba-rules T6).
 */

export const CONTRACT_YEARS_SOURCE = {
  name: "gabriel1200/site_Data, from Spotrac and RealGM",
  url: years.sourceUrl,
  asOf: years.asOf,
};

export const SEASONS = years.seasons.slice(0, 5);
export const CAP_GROWTH = recentCapGrowth(3);
export const OUTLOOK_YEARS: ProjectedLeagueYear[] = projectLeagueYears(
  L,
  CAP_GROWTH,
  SEASONS.length - 1,
);

export type CellStatus = "guaranteed" | "player" | "team" | "nonGuaranteed" | "dead";
export interface SheetRow {
  name: string;
  /** Salary and status by season; missing when not under contract. */
  cells: Partial<Record<string, { salary: number; status: CellStatus }>>;
  freeAgency?: { season: string; type: string };
  dead: boolean;
}

interface Source {
  name: string;
  team: string;
  years: { season: string; salary: number; status: Exclude<CellStatus, "dead"> }[];
  dead: { season: string; amount: number }[];
  freeAgency: { season: string; type: string } | null;
}

export interface TeamOutlook {
  rows: SheetRow[];
  /** Totals by season: everything, and the part that's certain (guaranteed + dead money). */
  totals: { season: string; all: number; certain: number; options: number }[];
  outlook: OutlookRow[];
}

export function teamOutlook(code: string): TeamOutlook | undefined {
  const src = (years.players as Source[]).filter((p) => p.team === code);
  if (!src.length) return undefined;
  const rows: SheetRow[] = src.map((p) => {
    const cells: SheetRow["cells"] = {};
    for (const y of p.years) cells[y.season] = { salary: y.salary, status: y.status };
    for (const d of p.dead) cells[d.season] = { salary: d.amount, status: "dead" };
    return {
      name: p.name,
      cells,
      freeAgency: p.freeAgency ?? undefined,
      dead: p.years.length === 0,
    };
  });
  const first = (r: SheetRow) => r.cells[SEASONS[0]!]?.salary ?? 0;
  rows.sort((a, b) => Number(a.dead) - Number(b.dead) || first(b) - first(a));

  const totals = SEASONS.map((season) => {
    let all = 0;
    let certain = 0;
    let options = 0;
    for (const r of rows) {
      const c = r.cells[season];
      if (!c) continue;
      all += c.salary;
      if (c.status === "guaranteed" || c.status === "dead") certain += c.salary;
      else options += c.salary;
    }
    return { season, all, certain, options };
  });
  const outlook = capOutlook(
    totals.map((t) => ({ season: t.season as `${number}-${number}`, teamSalary: t.all })),
    OUTLOOK_YEARS,
  );
  return { rows, totals, outlook };
}
