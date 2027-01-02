import type { LeagueYear } from "./league";
import { capOutlook, type OutlookRow, type TaxHistory } from "./outlook";
import { stretchWaived } from "./stretch";
import type { Season } from "./types";

/**
 * Scenarios: a team's salary by season after a set of moves. docs/cba/scenarios.md SC1–SC6.
 * Arithmetic only. Whether each move is allowed is checked by the trade, signing, contract
 * and stretch engines.
 */

export type CellStatus = "guaranteed" | "player" | "team" | "nonGuaranteed" | "dead";

export interface ScenarioPlayer {
  name: string;
  seasons: { season: Season | string; salary: number; status: CellStatus }[];
}

export type Move =
  | { kind: "waive"; name: string; stretch?: boolean }
  | { kind: "trade"; out: string[]; in: ScenarioPlayer[] }
  | { kind: "sign"; name: string; salary: number; seasons: number; raise: number; from: string }
  | { kind: "decline"; name: string; season: string };

export interface ScenarioOptions {
  league: LeagueYear;
  /** When waivers happen, for the stretch rules (S1–S2). Default: offseason. */
  when?: "offseason" | "season";
  /** Seasons this team was over the tax, for the repeater rates. */
  taxHistory?: TaxHistory;
}

const nextSeason = (s: string, k = 1) => {
  const y = Number(s.slice(0, 4)) + k;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
};

/** SC1–SC2: what a waived contract leaves on the books. */
function waive(
  p: ScenarioPlayer,
  stretch: boolean,
  opts: ScenarioOptions,
  deadSoFar: (season: string) => number,
  notes: string[],
): ScenarioPlayer {
  const owed = p.seasons.filter(
    (s) => s.status === "guaranteed" || s.status === "player" || s.status === "dead",
  );
  const plain = { name: p.name, seasons: owed.map((s) => ({ ...s, status: "dead" as const })) };
  if (!stretch || !owed.length) return plain;
  const start = owed[0]!.season;
  const result = stretchWaived(
    {
      remaining: owed.map((s) => s.salary),
      when: opts.when ?? "offseason",
      existingDeadMoney: Array.from({ length: 2 * owed.length + 2 }, (_, i) =>
        deadSoFar(nextSeason(start, i)),
      ),
    },
    opts.league,
  );
  if (!result.allowed) {
    notes.push(`${p.name} can't be stretched (${result.rule}): ${result.reason}`);
    return plain;
  }
  return {
    name: p.name,
    seasons: result.schedule.map((salary, i) => ({
      season: nextSeason(start, i),
      salary,
      status: "dead" as const,
    })),
  };
}

export function applyMoves(
  players: ScenarioPlayer[],
  moves: Move[],
  opts: ScenarioOptions,
): { players: ScenarioPlayer[]; notes: string[] } {
  let team = players.map((p) => ({ ...p, seasons: [...p.seasons] }));
  const notes: string[] = [];
  const find = (name: string) => team.find((p) => p.name === name);
  const deadIn = (season: string) =>
    team
      .flatMap((p) => p.seasons)
      .filter((s) => s.status === "dead" && s.season === season)
      .reduce((a, s) => a + s.salary, 0);

  for (const m of moves) {
    if (m.kind === "waive") {
      const p = find(m.name);
      if (!p) {
        notes.push(`${m.name} isn't on the team; waive skipped.`);
        continue;
      }
      team = team.filter((x) => x !== p);
      team.push(waive(p, !!m.stretch, opts, deadIn, notes));
    } else if (m.kind === "trade") {
      for (const name of m.out) {
        if (!find(name)) notes.push(`${name} isn't on the team; left out of the trade.`);
      }
      team = team.filter((p) => !m.out.includes(p.name));
      team.push(...m.in.map((p) => ({ ...p, seasons: [...p.seasons] })));
    } else if (m.kind === "sign") {
      team.push({
        name: m.name,
        seasons: Array.from({ length: m.seasons }, (_, i) => ({
          season: nextSeason(m.from, i),
          salary: Math.round(m.salary * (1 + m.raise * i)),
          status: "guaranteed" as const,
        })),
      });
    } else {
      const p = find(m.name);
      const cut = p?.seasons.findIndex((s) => s.season === m.season) ?? -1;
      if (!p || cut < 0) {
        notes.push(`${m.name} has no ${m.season} season to decline.`);
        continue;
      }
      const s = p.seasons[cut]!;
      if (s.status !== "player" && s.status !== "team")
        notes.push(`${m.name}'s ${m.season} isn't an option; dropped anyway.`);
      p.seasons = p.seasons.slice(0, cut);
    }
  }
  return { players: team, notes };
}

/** Salary on the books each season, dead money included. */
export function payrollBySeason(players: ScenarioPlayer[], seasons: string[]): number[] {
  return seasons.map((season) =>
    players
      .flatMap((p) => p.seasons)
      .filter((s) => s.season === season)
      .reduce((a, s) => a + s.salary, 0),
  );
}

export interface ScenarioRow {
  season: string;
  before: number;
  after: number;
  change: number;
  beforeOutlook: OutlookRow;
  afterOutlook: OutlookRow;
}

/** SC6: standing pat against the scenario, season by season, for the seasons in `years`. */
export function compareScenario(
  players: ScenarioPlayer[],
  moves: Move[],
  years: LeagueYear[],
  opts: ScenarioOptions,
): ScenarioRow[] & { notes?: string[] } {
  const seasons = years.map((y) => y.season);
  const after = applyMoves(players, moves, opts);
  const b = payrollBySeason(players, seasons);
  const a = payrollBySeason(after.players, seasons);
  const out = (vals: number[]) =>
    capOutlook(
      seasons.map((season, i) => ({ season: season as Season, teamSalary: vals[i]! })),
      years,
      opts.taxHistory,
    );
  const bo = out(b);
  const ao = out(a);
  const rows: ScenarioRow[] & { notes?: string[] } = seasons.map((season, i) => ({
    season,
    before: b[i]!,
    after: a[i]!,
    change: a[i]! - b[i]!,
    beforeOutlook: bo[i]!,
    afterOutlook: ao[i]!,
  }));
  rows.notes = after.notes;
  return rows;
}
