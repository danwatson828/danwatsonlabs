import {
  capOutlook,
  minimumSalary,
  resignOwnFreeAgent,
  summerAfter,
  summerPlan,
  type BirdStatus,
  type OwnFreeAgent,
  type ProjectedLeagueYear,
  type SummerAfter,
  type SummerHow,
  type SummerMove,
  type SummerResult,
  type TaxHistory,
} from "@dwl/cba-rules";

/**
 * The reader's choices for one team's summer, turned into what the rules engine takes. Safe in
 * the browser. The rules are summerPlan in cba-rules.
 */

interface Deal {
  salary: number;
  status: "guaranteed" | "player" | "team" | "nonGuaranteed";
}

export interface SummerPlayer {
  key: string;
  name: string;
  team: string;
  age?: number;
  /** Projected Game Score next season. */
  gs?: number;
  /** And the season after. */
  gsAfter?: number;
  /** What next season's play usually gets paid. */
  worth?: number;
  /** This season's salary. */
  last: number;
  yearsOfService: number;
  /** Next season's contract, if there is one. */
  next?: Deal;
  /** The season after that. */
  after?: Deal;
  worthAfter?: number;
  /** UFA or RFA, for a contract ending this summer. */
  type?: string;
  bird: BirdStatus;
  afterRookieScale: boolean;
}

export interface SummerData {
  code: string;
  season: string;
  league: ProjectedLeagueYear;
  averageSalary: number;
  dead: number;
  /** Seasons they were over the tax. This one counts at today's payroll. */
  taxHistory: TaxHistory;
  /** The season after the one being planned. */
  after: { season: string; league: ProjectedLeagueYear; dead: number };
  players: SummerPlayer[];
  picks: { label: string; slot: number }[];
  /** Other teams' likely free agents. */
  market: SummerPlayer[];
  /** Game Score of a player on the minimum, who fills an empty rotation spot. */
  replacementGs: number;
  /** Wins over a season for one point of Game Score in the rotation. */
  winsPerGs: number;
}

/** Another team, as a trade partner sees it on day one of the summer. */
export interface SummerTeam {
  name: string;
  /** With its cap holds, picks and empty spots, which decide whether it has room. */
  teamSalary: number;
  apronSalary: number;
  /** Under contract next season, most valuable first. */
  players: SummerPlayer[];
}
export type SummerTeams = Record<string, SummerTeam>;

export interface Choice {
  /** His option is turned down, or his non-guaranteed deal dropped. */
  out?: boolean;
  plan?: OwnFreeAgent["plan"];
  salary?: number;
  bird?: BirdStatus;
}
export interface Choices {
  own: Record<string, Choice>;
  signings: { key: string; salary: number }[];
  /** In order, as player keys. */
  trades: { team: string; out: string[]; in: string[] }[];
}

/** What he'd likely sign for: his projected worth, or the minimum when that's less or unknown. */
export const askOf = (p: SummerPlayer, d: SummerData) =>
  Math.max(minimumSalary(p.yearsOfService, d.league), Math.round((p.worth ?? 0) / 1e5) * 1e5);

/** Options as they look today: each side keeps what's worth it to them. */
const dropped = (deal: Deal | undefined, worth: number | undefined) =>
  deal !== undefined &&
  worth !== undefined &&
  (deal.status === "player"
    ? worth > deal.salary
    : deal.status === "team" || deal.status === "nonGuaranteed"
      ? worth < deal.salary
      : false);
export const likelyOut = (p: SummerPlayer) => dropped(p.next, p.worth);

export const isOut = (p: SummerPlayer, c: Choices) =>
  !p.next || (p.next.status !== "guaranteed" && (c.own[p.key]?.out ?? likelyOut(p)));

/** A dropped non-guaranteed deal is a waiver: no rights, no hold. */
export const isFreeAgent = (p: SummerPlayer, c: Choices) =>
  isOut(p, c) && p.next?.status !== "nonGuaranteed";

export const limitOf = (p: SummerPlayer, d: SummerData, bird = p.bird) =>
  resignOwnFreeAgent(
    {
      bird,
      priorSalary: p.last,
      yearsOfService: p.yearsOfService,
      averageSalaryPriorYear: d.averageSalary,
    },
    d.league,
  ).maxFirstYear;

export const PRESETS = {
  start: "Day one",
  back: "Bring everyone back",
  room: "Most cap room",
} as const;
export type Preset = keyof typeof PRESETS;

export function preset(kind: Preset, d: SummerData): Choices {
  const own: Choices["own"] = {};
  const fresh: Choices = { own: {}, signings: [], trades: [] };
  for (const p of d.players) {
    const team = p.next?.status === "team" || p.next?.status === "nonGuaranteed";
    if (kind === "room") own[p.key] = { ...(team && { out: true }), plan: "release" };
    if (kind === "back" && p.next && team) own[p.key] = { out: false };
    else if (kind === "back" && isOut(p, fresh))
      own[p.key] = { plan: "sign", salary: Math.min(askOf(p, d), limitOf(p, d)) };
  }
  return { own, signings: [], trades: [] };
}

/** Trades with everyone in them still under contract, and a team whose books have loaded. */
function tradesOf(d: SummerData, c: Choices, teams: SummerTeams) {
  const here = new Map(d.players.filter((p) => !isOut(p, c)).map((p) => [p.key, p]));
  return c.trades.flatMap((t, at) => {
    const books = teams[t.team];
    if (!books) return [];
    const there = new Map(books.players.map((p) => [p.key, p]));
    const out = t.out.flatMap((k) => here.get(k) ?? []);
    const inc = t.in.flatMap((k) => there.get(k) ?? []);
    return out.length + inc.length ? [{ at, team: t.team, out, in: inc }] : [];
  });
}

/** The ruling on each of the reader's trades. None for one that's still empty or loading. */
export function rulingsOf(d: SummerData, c: Choices, r: SummerResult, teams: SummerTeams) {
  const made = tradesOf(d, c, teams);
  return c.trades.map((_, at) => r.trades[made.findIndex((t) => t.at === at)]);
}

/** Who is under contract next season once the trades that work are made. */
export function rosterOf(d: SummerData, c: Choices, r: SummerResult, teams: SummerTeams = {}) {
  let roster = d.players.filter((p) => !isOut(p, c));
  tradesOf(d, c, teams).forEach((t, i) => {
    if (r.trades[i]?.status === "not_legal") return;
    roster = [...roster.filter((p) => !t.out.includes(p)), ...t.in];
  });
  return roster;
}

export function planOf(d: SummerData, c: Choices, teams: SummerTeams = {}): SummerResult {
  const market = new Map(d.market.map((p) => [p.key, p]));
  const piece = (p: SummerPlayer) => ({
    name: p.key,
    salary: p.next!.salary,
    minimum: p.next!.salary <= minimumSalary(p.yearsOfService, d.league),
  });
  return summerPlan(
    {
      contracts: d.players
        .filter((p) => !isOut(p, c))
        .map((p) => ({ name: p.key, salary: p.next!.salary })),
      dead: d.dead,
      trades: tradesOf(d, c, teams).map((t) => ({
        team: t.team,
        out: t.out.map(piece),
        in: t.in.map(piece),
      })),
      partners: teams,
      own: d.players
        .filter((p) => isFreeAgent(p, c))
        .map((p) => ({
          name: p.key,
          bird: c.own[p.key]?.bird ?? p.bird,
          priorSalary: p.last,
          yearsOfService: p.yearsOfService,
          afterRookieScale: p.afterRookieScale,
          plan: c.own[p.key]?.plan ?? "hold",
          salary: c.own[p.key]?.salary ?? askOf(p, d),
        })),
      picks: d.picks.map((p) => p.slot),
      signings: c.signings.flatMap((s) => {
        const p = market.get(s.key);
        return p ? [{ name: p.key, salary: s.salary, yearsOfService: p.yearsOfService }] : [];
      }),
      averageSalary: d.averageSalary,
    },
    d.league,
  );
}

/** The books a season later, and who from this plan is a free agent by then. */
export function afterOf(
  d: SummerData,
  c: Choices,
  r: SummerResult,
  teams: SummerTeams = {},
): SummerAfter & { ending: SummerPlayer[]; signed: SummerPlayer[] } {
  const stays = rosterOf(d, c, r, teams);
  const signed = (p: SummerPlayer) => p.after && !dropped(p.after, p.worthAfter);
  // A minimum deal is a minimum deal, even for a player they have Bird rights to.
  const byKey = new Map([...d.players, ...d.market].map((p) => [p.key, p]));
  const isMinimum = (m: SummerMove) =>
    m.salary <= minimumSalary(byKey.get(m.name)!.yearsOfService, d.league);
  const short = r.moves.filter((m) => m.how && isMinimum(m));
  const later = summerAfter(
    {
      contracts: stays.filter(signed).map((p) => ({ name: p.key, salary: p.after!.salary })),
      dead: d.after.dead,
      moves: r.moves.filter((m) => !short.includes(m)),
      picks: d.picks.map((p) => p.slot),
    },
    d.league,
    d.after.league,
  );
  const ending = [...stays.filter((p) => !signed(p)), ...short.map((m) => byKey.get(m.name)!)].sort(
    (a, b) => (b.worth ?? 0) - (a.worth ?? 0),
  );
  const deals = new Set(later.deals.map((x) => x.name));
  return {
    ...later,
    ending,
    signed: [...stays.filter(signed), ...[...byKey.values()].filter((p) => deals.has(p.key))],
  };
}

/** The tax bill in the planned season and the one after, each at the rate their history sets. */
export const taxOf = (d: SummerData, payroll: number, after: number) =>
  capOutlook(
    [
      { season: d.league.season, teamSalary: payroll },
      { season: d.after.league.season, teamSalary: after },
    ],
    [d.league, d.after.league],
    d.taxHistory,
  );

const ROTATION = 8;
/** The top eight, with players on the minimum in any spot nobody better fills. */
const top = (ps: SummerPlayer[], d: SummerData, season: "gs" | "gsAfter") =>
  [
    ...ps.flatMap((p) => p[season] ?? []),
    ...Array.from({ length: ROTATION }, () => d.replacementGs),
  ]
    .sort((a, b) => b - a)
    .slice(0, ROTATION)
    .reduce((a, b) => a + b, 0);

/** Wins next season against bringing this whole team back: the top eight, before and after. */
export function winsAgainstBack(
  d: SummerData,
  c: Choices,
  r: SummerResult,
  teams: SummerTeams = {},
): number {
  const signed = new Set(r.moves.filter((m) => m.how).map((m) => m.name));
  const after = [
    ...rosterOf(d, c, r, teams),
    ...[...d.players, ...d.market].filter((p) => signed.has(p.key)),
  ];
  return (top(after, d, "gs") - top(d.players, d, "gs")) * d.winsPerGs;
}

/**
 * The same a season later, from the players each plan has signed for it. Spots left open count as
 * players on the minimum, so what the room could buy is on top of this.
 */
export function winsAfterAgainstBack(d: SummerData, signed: SummerPlayer[]): number {
  const back = preset("back", d);
  const theirs = afterOf(d, back, planOf(d, back)).signed;
  return (top(signed, d, "gsAfter") - top(theirs, d, "gsAfter")) * d.winsPerGs;
}

export const HOW: Record<SummerHow, string> = {
  cap_room: "cap room",
  non_taxpayer_mle: "mid-level",
  bi_annual: "bi-annual",
  taxpayer_mle: "taxpayer mid-level",
  room_mle: "room mid-level",
  minimum: "minimum",
  bird: "Bird rights",
  early_bird: "Early Bird rights",
  non_bird: "Non-Bird rights",
};

const PLANS = { h: "hold", s: "sign", r: "release" } as const;
const BIRDS = { f: "full", e: "early", n: "none" } as const;
const letterOf = <T extends Record<string, string>>(codes: T, v?: string) =>
  Object.keys(codes).find((k) => codes[k] === v) ?? "";
const dollars = (s: string | undefined) =>
  s && /^\d{1,9}$/.test(s) ? Math.min(Number(s), 2e8) : undefined;

export const MAX_TRADES = 5;

/** A plan as link parameters: the starting point, then only what was changed from it. */
export function toQuery(from: Preset, c: Choices, d: SummerData): URLSearchParams {
  const q = new URLSearchParams();
  const base = preset(from, d).own;
  if (from !== "start") q.set("from", from);
  for (const p of d.players) {
    const mine = c.own[p.key];
    const was = base[p.key];
    if (!mine || (["out", "plan", "salary", "bird"] as const).every((k) => mine[k] === was?.[k]))
      continue;
    const out = mine.out === undefined ? "" : mine.out ? "1" : "0";
    const pay = mine.salary === undefined ? "" : String(Math.round(mine.salary));
    q.append(
      "own",
      [p.key, out, letterOf(PLANS, mine.plan), pay, letterOf(BIRDS, mine.bird)].join("~"),
    );
  }
  for (const s of c.signings) q.append("add", `${s.key}~${Math.round(s.salary)}`);
  for (const t of c.trades) q.append("trade", [t.team, t.out.join("|"), t.in.join("|")].join("~"));
  return q;
}

/** The plan in a link. Anything it names that no longer exists is skipped. */
export function fromQuery(
  q: Pick<URLSearchParams, "get" | "getAll">,
  d: SummerData,
): { from: Preset; edited: boolean; choices: Choices } {
  const asked = q.get("from");
  const from: Preset =
    asked !== null && Object.hasOwn(PRESETS, asked) ? (asked as Preset) : "start";
  const choices = preset(from, d);
  const players = new Set(d.players.map((p) => p.key));
  const market = new Set(d.market.map((p) => p.key));
  let edited = false;
  for (const row of q.getAll("own")) {
    const [key = "", out, plan = "", pay, bird = ""] = row.split("~");
    if (!players.has(key)) continue;
    const salary = dollars(pay);
    choices.own[key] = {
      ...((out === "0" || out === "1") && { out: out === "1" }),
      ...(Object.hasOwn(PLANS, plan) && { plan: PLANS[plan as keyof typeof PLANS] }),
      ...(salary !== undefined && { salary }),
      ...(Object.hasOwn(BIRDS, bird) && { bird: BIRDS[bird as keyof typeof BIRDS] }),
    };
    edited = true;
  }
  for (const row of q.getAll("add")) {
    const [key = "", pay] = row.split("~");
    const salary = dollars(pay);
    if (salary === undefined || !market.delete(key)) continue;
    choices.signings.push({ key, salary });
    edited = true;
  }
  // Their players load after the page does, so planOf checks those.
  const sent = new Set<string>();
  for (const row of q.getAll("trade").slice(0, MAX_TRADES)) {
    const [team = "", out = "", inc = ""] = row.split("~");
    if (!/^[A-Z]{3}$/.test(team) || team === d.code) continue;
    const fresh = (keys: string) =>
      keys
        .split("|")
        .filter((k) => k && !sent.has(k) && sent.add(k))
        .slice(0, 15);
    choices.trades.push({ team, out: fresh(out).filter((k) => players.has(k)), in: fresh(inc) });
    edited = true;
  }
  return { from, edited, choices };
}
