import "server-only";
import { capStatus } from "@/lib/cap-status";
import type { ExampleTeam } from "@/lib/example-league";
import { booksOf, TEAMS } from "@/lib/league";
import { rosterOf } from "@/lib/rosters";

/**
 * Every team in the shape the one-question tools use (check a trade, find a deal, sign, waive).
 * Salaries and payroll come from the same books as every other page (lib/league), money still
 * owed to waived players included. Signing dates aren't in the data, so the rules about trading
 * a player soon after he signs can't be checked.
 */
export function tradeTeams(): ExampleTeam[] {
  return TEAMS.map((t) => ({
    code: t.code,
    name: t.name,
    note: capStatus(t.position).label,
    teamSalary: t.payroll,
    rosterSize: rosterOf(t.code)?.standardCount ?? 15,
    players: booksOf(t.code)
      .filter((c) => !c.dead && c.salary > 0)
      .map((c) => ({ name: c.name, position: c.pos, salary: c.salary })),
  })).sort((a, b) => a.name.localeCompare(b.name));
}
