import type { LeagueYear } from "./league";
import type { Apron, TeamVerdict, TradedPlayer, TradeTeam } from "./trade";
import { checkTrade } from "./trade";

/** A team as the search sees it: payroll facts plus the players it would trade. */
export interface Roster {
  team: string;
  teamSalary: number;
  /** Apron Team Salary; defaults to Team Salary. */
  apronSalary?: number;
  usedTaxpayerMle?: boolean;
  hardCappedAt?: Apron;
  rosterSize: number;
  twoWayOnLists?: number;
  players: TradedPlayer[];
}

export interface SearchInput {
  tradeDate: string;
  phase?: TradeTeam["phase"];
  team: Roster;
  /** Names of the players this team wants to move. */
  sending: string[];
  partners: Roster[];
  /** Most players to take back in one package. Default 2. */
  maxIncoming?: number;
}

export interface TradeOption {
  partner: string;
  incoming: TradedPlayer[];
  /** One verdict per team, this team first. */
  verdicts: TeamVerdict[];
  /** True when both teams' verdicts are "legal"; false when one needs consent, a roster move or can't be told. */
  works: boolean;
  /** Salary this team takes back minus salary it sends. */
  salaryChange: number;
}

export interface SearchResult {
  options: TradeOption[];
  /** Packages checked in total. */
  checked: number;
}

const sum = (ps: TradedPlayer[]) => ps.reduce((a, p) => a + p.salary, 0);

function subsets<T>(items: T[], max: number): T[][] {
  const out: T[][] = [];
  const walk = (start: number, picked: T[]) => {
    if (picked.length > 0) out.push(picked);
    if (picked.length === max) return;
    for (let i = start; i < items.length; i++) walk(i + 1, [...picked, items[i]!]);
  };
  walk(0, []);
  return out;
}

function side(
  r: Roster,
  out: TradedPlayer[],
  inc: TradedPlayer[],
  phase: TradeTeam["phase"],
): TradeTeam {
  return {
    team: r.team,
    teamSalaryBefore: r.teamSalary,
    apronSalaryAfter: (r.apronSalary ?? r.teamSalary) - sum(out) + sum(inc),
    usedTaxpayerMle: r.usedTaxpayerMle,
    hardCappedAt: r.hardCappedAt,
    phase,
    rosterBefore: r.rosterSize,
    twoWayOnLists: r.twoWayOnLists,
    outgoing: out,
    incoming: inc.map(({ name, salary }) => ({ name, salary })),
  };
}

/**
 * Every package of up to `maxIncoming` players from each partner that the full trade check
 * (checkTrade) doesn't rule out for either team. The search adds no rules of its own.
 */
export function findTrades(input: SearchInput, league: LeagueYear): SearchResult {
  const out = input.team.players.filter((p) => input.sending.includes(p.name));
  if (out.length === 0) throw new Error("Pick at least one player to send.");
  const phase = input.phase ?? "regular_season";
  const options: TradeOption[] = [];
  let checked = 0;

  for (const partner of input.partners) {
    for (const inc of subsets(partner.players, input.maxIncoming ?? 2)) {
      checked++;
      const verdicts = checkTrade(
        {
          tradeDate: input.tradeDate,
          teams: [side(input.team, out, inc, phase), side(partner, inc, out, phase)],
        },
        league,
      );
      if (verdicts.some((v) => v.status === "not_legal")) continue;
      options.push({
        partner: partner.team,
        incoming: inc,
        verdicts,
        works: verdicts.every((v) => v.status === "legal"),
        salaryChange: sum(inc) - sum(out),
      });
    }
  }

  options.sort(
    (a, b) =>
      Number(b.works) - Number(a.works) ||
      a.incoming.length - b.incoming.length ||
      Math.abs(a.salaryChange) - Math.abs(b.salaryChange),
  );
  return { options, checked };
}
