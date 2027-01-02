import { capHold, resignOwnFreeAgent, type FreeAgent } from "./bird";
import { minimumSalary } from "./contracts";
import type { LeagueYear } from "./league";
import { rookieCapHold, rookieContract } from "./rookie";
import { signingOptions, type SigningException, type SigningTeam } from "./signing";
import type { Apron } from "./trade";

/**
 * One team's summer, added up in the order teams do it: clear the books, sign other teams' free
 * agents into cap room or exceptions, then go over the cap to re-sign its own with Bird rights.
 * Art. VII §4(a), (d)–(g); §2(e)(1); §6. docs/cba/summer.md.
 *
 * Not modeled: trades, sign-and-trades, qualifying offers in Apron Team Salary, two-way players'
 * holds, and the §4(d)(6) limit on rookies whose options were declined.
 */

/** A team counts at least this many players in the summer; empty spots cost a rookie minimum. */
const ROSTER_FLOOR = 12;

export interface OwnFreeAgent extends FreeAgent {
  name: string;
  /** Keep his rights and his hold, renounce him, or re-sign him at `salary`. */
  plan: "hold" | "release" | "sign";
  salary?: number;
}

export interface SummerPlan {
  /** Everyone under contract, options picked up included. */
  contracts: { name: string; salary: number }[];
  /** Money owed to waived players. */
  dead: number;
  own: OwnFreeAgent[];
  /** Draft slots of its unsigned first-round picks. */
  picks: number[];
  /** Other teams' free agents and what each would be paid. */
  signings: { name: string; salary: number; yearsOfService: number }[];
  /** Last season's average player salary, for Early Bird limits and cap holds. */
  averageSalary: number;
}

export type SummerHow = SigningException | "bird" | "early_bird" | "non_bird";

export interface SummerMove {
  name: string;
  salary: number;
  /** What lets the team sign him, or null if nothing does. */
  how: SummerHow | null;
  /** The most he could be paid that way, or the most any way left could pay. */
  most: number;
}

export interface SummerResult {
  /** Free agents still on the cap when the signing starts. */
  holds: { name: string; amount: number }[];
  emptySpots: number;
  /** Cap holds for its first-round picks. */
  picks: number;
  /** Contracts, holds and picks, without the charge for empty spots. */
  beforeSpots: number;
  /** Team Salary before anyone signs: contracts, holds, picks and empty spots. */
  opening: number;
  /** The cap minus `opening`; below zero means over. */
  room: number;
  /** In signing order. */
  moves: SummerMove[];
  /** Salaries at the end: contracts, signings that work, picks and waived players. */
  payroll: number;
  players: number;
  hardCap?: Apron;
  /** What it can still offer one more free agent, over the minimum, each way. */
  left: { how: SigningException; most: number }[];
}

const RIGHTS = { full: "bird", early: "early_bird", none: "non_bird" } as const;

/** §4(d). A minimum player counts only what his team pays: at most the two-year minimum, (4)–(5). */
export function summerHold(p: FreeAgent, averageSalary: number, league: LeagueYear): number {
  const floor = minimumSalary(Math.min(p.yearsOfService, 2), league);
  // His last salary was set on last season's scale, so the test allows for a year of growth.
  const wasMinimum = p.priorSalary <= minimumSalary(p.yearsOfService, league);
  return wasMinimum ? floor : Math.max(floor, capHold(p, averageSalary, league));
}

export function summerPlan(p: SummerPlan, league: LeagueYear): SummerResult {
  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
  const spot = minimumSalary(0, league);

  const limit = (f: OwnFreeAgent) =>
    resignOwnFreeAgent({ ...f, averageSalaryPriorYear: p.averageSalary }, league).maxFirstYear;
  const signing = p.own.filter((f) => f.plan === "sign" && f.salary !== undefined);
  const withRights = signing.filter((f) => f.salary! <= limit(f));
  // Paid above his rights: renounced, then signed like another team's free agent.
  const outside = [...p.signings, ...signing.filter((f) => f.salary! > limit(f))]
    .map((f) => ({ name: f.name, salary: f.salary!, yearsOfService: f.yearsOfService }))
    .sort((a, b) => b.salary - a.salary);

  const holds = p.own
    .filter((f) => f.plan === "hold" || withRights.includes(f))
    .map((f) => ({ name: f.name, amount: summerHold(f, p.averageSalary, league) }));
  const picks = sum(p.picks.map((slot) => rookieCapHold(slot, league)));
  const contracts = sum(p.contracts.map((c) => c.salary)) + p.dead;

  let counted = p.contracts.length + holds.length + p.picks.length;
  const empty = () => Math.max(0, ROSTER_FLOOR - counted);
  const emptySpots = empty();
  const base = contracts + picks + sum(holds.map((h) => h.amount));
  const opening = base + emptySpots * spot;

  const resigned = sum(withRights.map((f) => f.salary!));
  let signed = 0;
  let hardCappedAt: Apron | undefined;
  const used: NonNullable<SigningTeam["used"]> = {};
  const USED = {
    non_taxpayer_mle: "nonTaxpayerMle",
    taxpayer_mle: "taxpayerMle",
    room_mle: "roomMle",
    bi_annual: "biAnnual",
  } as const;
  let usedRoom = false;

  const team = (): SigningTeam => ({
    // The next man in fills an empty spot, so its charge comes off as he signs.
    teamSalary: base + signed + Math.max(0, empty() - 1) * spot,
    // A hard cap lasts all season, so the re-signings still to come count against it now.
    apronSalary: contracts + picks + resigned + signed,
    hardCappedAt,
    used,
    usedRoom,
  });
  const moves: SummerMove[] = outside.map(({ name, salary, yearsOfService }) => {
    const minimum = salary <= minimumSalary(yearsOfService, league);
    const { options, best } = signingOptions(
      team(),
      { firstYearSalary: salary, years: 1, minimum },
      league,
    );
    // Room is worth saving: a minimum deal never needs it.
    const pick = minimum
      ? (options.find((o) => o.exception === "minimum" && o.fits) ?? best)
      : best;
    if (!pick) {
      const most = Math.max(0, ...options.filter((o) => o.available).map((o) => o.maxFirstYear));
      return { name, salary, how: null, most };
    }
    signed += salary;
    counted++;
    hardCappedAt = pick.hardCapAfter;
    if (pick.exception === "cap_room") usedRoom = true;
    else if (pick.exception !== "minimum") {
      const key = USED[pick.exception];
      used[key] = (used[key] ?? 0) + salary;
    }
    return { name, salary, how: pick.exception, most: pick.maxFirstYear };
  });

  for (const f of withRights)
    moves.push({ name: f.name, salary: f.salary!, how: RIGHTS[f.bird], most: limit(f) });

  // Every way still open, for a $1 offer: how far it stretches before its own limit or a hard cap.
  const apron = contracts + picks + resigned + signed;
  const level = { first: league.firstApron, second: league.secondApron };
  const left = signingOptions(team(), { firstYearSalary: 1, years: 1 }, league)
    .options.filter((o) => o.fits)
    .map((o) => ({
      how: o.exception,
      most: Math.min(o.maxFirstYear, o.hardCapAfter ? level[o.hardCapAfter] - apron : Infinity),
    }))
    .filter((o) => o.most > spot);

  return {
    left,
    holds,
    emptySpots,
    picks,
    beforeSpots: base,
    opening,
    room: league.salaryCap - opening,
    moves,
    payroll: contracts + picks + signed + resigned,
    players: p.contracts.length + p.picks.length + moves.filter((m) => m.how).length,
    hardCap: hardCappedAt,
  };
}

export interface SummerAfter {
  /** This summer's new deals in their second season. */
  deals: { name: string; salary: number }[];
  payroll: number;
  players: number;
  /** The next cap minus payroll and empty spots, with every player whose deal ends let go. */
  room: number;
}

/**
 * What a summer leaves on the books a season later. New deals are taken to run at least two seasons
 * with the largest raise: 8% with Bird or Early Bird rights, 5% otherwise (§5(a)(1)–(2)). Minimum
 * deals are taken to end after one.
 */
export function summerAfter(
  p: {
    /** Everyone already signed for the later season. */
    contracts: { name: string; salary: number }[];
    dead: number;
    moves: SummerMove[];
    /** Slots of the first-rounders drafted this summer. */
    picks: number[];
  },
  league: LeagueYear,
  after: LeagueYear,
): SummerAfter {
  const deals = p.moves
    .filter((m) => m.how && m.how !== "minimum")
    .map((m) => ({
      name: m.name,
      salary: Math.round(m.salary * (m.how === "bird" || m.how === "early_bird" ? 1.08 : 1.05)),
    }));
  const picks = p.picks.map((slot) => rookieContract(slot, league).salaries[1]);
  const payroll = [
    p.dead,
    ...p.contracts.map((c) => c.salary),
    ...deals.map((d) => d.salary),
    ...picks,
  ].reduce((a, b) => a + b, 0);
  const players = p.contracts.length + deals.length + picks.length;
  const empty = Math.max(0, ROSTER_FLOOR - players) * minimumSalary(0, after);
  return { deals, payroll, players, room: after.salaryCap - payroll - empty };
}
