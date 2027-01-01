import {
  minimumSalary,
  resignOwnFreeAgent,
  summerPlan,
  type BirdStatus,
  type OwnFreeAgent,
  type ProjectedLeagueYear,
  type SummerHow,
  type SummerResult,
} from "@dwl/cba-rules";

/**
 * The reader's choices for one team's summer, turned into what the rules engine takes. Safe in
 * the browser. The rules are summerPlan in cba-rules.
 */

export interface SummerPlayer {
  key: string;
  name: string;
  team: string;
  age?: number;
  /** Projected Game Score next season. */
  gs?: number;
  /** What that usually gets paid. */
  worth?: number;
  /** This season's salary. */
  last: number;
  yearsOfService: number;
  /** Next season's contract, if there is one. */
  next?: { salary: number; status: "guaranteed" | "player" | "team" | "nonGuaranteed" };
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
  players: SummerPlayer[];
  picks: { label: string; slot: number }[];
  /** Other teams' likely free agents. */
  market: SummerPlayer[];
  /** Wins over a season for one point of Game Score in the rotation. */
  winsPerGs: number;
}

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
}

/** What he'd likely sign for: his projected worth, or the minimum when that's less or unknown. */
export const askOf = (p: SummerPlayer, d: SummerData) =>
  Math.max(minimumSalary(p.yearsOfService, d.league), Math.round((p.worth ?? 0) / 1e5) * 1e5);

/** Options as they look today: each side keeps what's worth it to them. */
export const likelyOut = (p: SummerPlayer) =>
  p.next !== undefined &&
  p.worth !== undefined &&
  (p.next.status === "player"
    ? p.worth > p.next.salary
    : p.next.status === "team" || p.next.status === "nonGuaranteed"
      ? p.worth < p.next.salary
      : false);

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
  const fresh: Choices = { own: {}, signings: [] };
  for (const p of d.players) {
    const team = p.next?.status === "team" || p.next?.status === "nonGuaranteed";
    if (kind === "room") own[p.key] = { ...(team && { out: true }), plan: "release" };
    if (kind === "back" && p.next && team) own[p.key] = { out: false };
    else if (kind === "back" && isOut(p, fresh))
      own[p.key] = { plan: "sign", salary: Math.min(askOf(p, d), limitOf(p, d)) };
  }
  return { own, signings: [] };
}

export function planOf(d: SummerData, c: Choices): SummerResult {
  const market = new Map(d.market.map((p) => [p.key, p]));
  return summerPlan(
    {
      contracts: d.players
        .filter((p) => !isOut(p, c))
        .map((p) => ({ name: p.key, salary: p.next!.salary })),
      dead: d.dead,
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

const ROTATION = 8;
const top = (ps: SummerPlayer[]) =>
  ps
    .flatMap((p) => p.gs ?? [])
    .sort((a, b) => b - a)
    .slice(0, ROTATION)
    .reduce((a, b) => a + b, 0);

/** Wins next season against bringing this whole team back: the top eight, before and after. */
export function winsAgainstBack(d: SummerData, c: Choices, r: SummerResult): number {
  const signed = new Set(r.moves.filter((m) => m.how).map((m) => m.name));
  const after = [
    ...d.players.filter((p) => !isOut(p, c) || signed.has(p.key)),
    ...d.market.filter((p) => signed.has(p.key)),
  ];
  return (top(after) - top(d.players)) * d.winsPerGs;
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
