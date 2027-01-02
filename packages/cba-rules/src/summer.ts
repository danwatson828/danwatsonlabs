import { capHold, resignOwnFreeAgent, type FreeAgent } from "./bird";
import { minimumSalary } from "./contracts";
import type { LeagueYear } from "./league";
import { checkSalaryMatching } from "./matching";
import { rookieCapHold, rookieContract } from "./rookie";
import {
  exceptionAmounts,
  signingOptions,
  type SigningException,
  type SigningTeam,
} from "./signing";
import { checkAggregation } from "./team-limits";
import { checkHardCap, type Apron } from "./trade";

/**
 * One team's summer, added up in the order teams do it: clear the books, trade, sign other teams'
 * free agents into cap room or exceptions, then go over the cap to re-sign its own with Bird
 * rights. Art. VII §4(a), (d)–(g); §2(e)(1); §6. docs/cba/summer.md.
 *
 * Not modeled: draft picks in trades, sign-and-trades, qualifying offers in Apron Team Salary, two-way players'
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

export interface SummerTradedPlayer {
  name: string;
  salary: number;
  /** On a minimum contract, which limits how many go in a three-for-fewer trade (§6(j)(4)(ii)). */
  minimum?: boolean;
}

/** A trade with one other team, made before anyone signs. */
export interface SummerTrade {
  team: string;
  out: SummerTradedPlayer[];
  in: SummerTradedPlayer[];
}

export interface SummerPlan {
  /** In the order they're made. */
  trades?: SummerTrade[];
  /** The books of each team traded with, going into the summer. */
  partners?: Record<string, { teamSalary: number; apronSalary: number }>;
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

export interface SummerTradeSide {
  status: "legal" | "not_legal" | "cant_tell";
  /** The most salary it could take back for what it sends. */
  most: number;
  reason: string;
  rules: string[];
}

export interface SummerTradeResult {
  team: string;
  /** The worse of the two. A trade that isn't legal changes nothing. */
  status: SummerTradeSide["status"];
  ours: SummerTradeSide;
  theirs: SummerTradeSide;
}

export interface SummerResult {
  /** In the order given. */
  trades: SummerTradeResult[];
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

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const pay = (ps: { salary: number }[]) => sum(ps.map((x) => x.salary));

interface Books {
  teamSalary: number;
  apronSalary: number;
  /** Re-signings still to come, which a hard cap has to leave space for (§2(e)(2)(i)). */
  toCome: number;
  hardCappedAt?: Apron;
  usedRoom?: boolean;
}

/** One team's side of a summer trade, and its books afterward. */
function tradeSide(
  b: Books,
  out: SummerTradedPlayer[],
  inc: SummerTradedPlayer[],
  league: LeagueYear,
): { side: SummerTradeSide; after: Books } {
  const amounts = exceptionAmounts(league);
  const room = league.salaryCap - b.teamSalary;
  // §6(n)(1): a team under the cap by less than its exceptions counts as over it.
  const roomTeam = b.usedRoom || room >= amounts.nonTaxpayerMle + amounts.biAnnual;
  const change = pay(inc) - pay(out);
  const apronSalary = b.apronSalary + change;
  const matching = checkSalaryMatching(
    {
      outgoing: out.map((x) => x.salary),
      incoming: pay(inc),
      teamSalaryBefore: roomTeam ? b.teamSalary : Math.max(b.teamSalary, league.salaryCap),
      apronSalaryAfter: apronSalary,
    },
    league,
  );
  const aggregation = checkAggregation(
    {
      tradeDate: `${league.season.slice(0, 4)}-07-10`,
      method: matching.method,
      incomingCount: inc.length,
      outgoing: out.map((x) => ({ name: x.name, minimumTradedPlayer: x.minimum })),
    },
    league,
  );
  const hardCap = checkHardCap(
    {
      hardCappedAt: b.hardCappedAt,
      apronSalaryAfter: apronSalary + b.toCome,
      method: matching.method,
      outgoingCount: out.length,
    },
    league,
  );
  const problem =
    [matching, aggregation, hardCap].find((v) => v.status === "not_legal") ??
    [matching, aggregation, hardCap].find((v) => v.status === "cant_tell");
  return {
    side: {
      status: problem?.status ?? "legal",
      most: matching.maxIncoming,
      reason: (problem ?? matching).explanation,
      rules: (problem ?? matching).rules,
    },
    after: {
      ...b,
      teamSalary: b.teamSalary + change,
      apronSalary,
      hardCappedAt: hardCap.hardCapAfter,
      usedRoom: b.usedRoom || (matching.method === "room" && change > 0),
    },
  };
}

export function summerPlan(p: SummerPlan, league: LeagueYear): SummerResult {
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
  const resigned = sum(withRights.map((f) => f.salary!));

  let roster = p.contracts;
  let hardCappedAt: Apron | undefined;
  let usedRoom = false;
  const partners = new Map<string, Books>(
    Object.entries(p.partners ?? {}).map(([team, b]) => [team, { ...b, toCome: 0 }]),
  );
  const trades = (p.trades ?? []).map((t): SummerTradeResult => {
    const contracts = pay(roster) + p.dead + picks;
    const spots = ROSTER_FLOOR - roster.length - holds.length - p.picks.length;
    const ours = tradeSide(
      {
        teamSalary: contracts + sum(holds.map((h) => h.amount)) + Math.max(0, spots) * spot,
        apronSalary: contracts,
        toCome: resigned,
        hardCappedAt,
        usedRoom,
      },
      t.out,
      t.in,
      league,
    );
    const books = partners.get(t.team);
    if (!books) throw new Error(`No books for ${t.team}`);
    const theirs = tradeSide(books, t.in, t.out, league);
    const gone = t.out.find((x) => !roster.some((c) => c.name === x.name));
    if (gone)
      ours.side = {
        status: "not_legal",
        most: 0,
        reason: `${gone.name} isn't under contract here.`,
        rules: [],
      };
    const both = [ours.side.status, theirs.side.status];
    const status = (["not_legal", "cant_tell"] as const).find((s) => both.includes(s)) ?? "legal";
    if (status !== "not_legal") {
      roster = [...roster.filter((c) => !t.out.some((x) => x.name === c.name)), ...t.in];
      ({ hardCappedAt, usedRoom = false } = ours.after);
      partners.set(t.team, theirs.after);
    }
    return { team: t.team, status, ours: ours.side, theirs: theirs.side };
  });
  const contracts = pay(roster) + p.dead;

  let counted = roster.length + holds.length + p.picks.length;
  const empty = () => Math.max(0, ROSTER_FLOOR - counted);
  const emptySpots = empty();
  const base = contracts + picks + sum(holds.map((h) => h.amount));
  const opening = base + emptySpots * spot;

  let signed = 0;
  const used: NonNullable<SigningTeam["used"]> = {};
  const USED = {
    non_taxpayer_mle: "nonTaxpayerMle",
    taxpayer_mle: "taxpayerMle",
    room_mle: "roomMle",
    bi_annual: "biAnnual",
  } as const;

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
    trades,
    left,
    holds,
    emptySpots,
    picks,
    beforeSpots: base,
    opening,
    room: league.salaryCap - opening,
    moves,
    payroll: contracts + picks + signed + resigned,
    players: roster.length + p.picks.length + moves.filter((m) => m.how).length,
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
