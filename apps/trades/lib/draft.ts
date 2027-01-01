import "server-only";
import {
  checkStepien,
  LEAGUE_2026_27 as L,
  lotteryOdds,
  minimumSalary,
  rookieContract,
  untradable,
  type DraftPick,
  type Holding,
} from "@dwl/cba-rules";
import {
  backtestCarryover,
  draftValueCurve,
  simulateDrafts,
  type HistoryPick,
  type PickOutlook,
  type SeasonRun,
} from "@dwl/player-model/draft";
import { simulateRest, winProbability, winSpread } from "@dwl/player-model/season";
import picksData from "../../../data/nba/draft_picks.json";
import historyData from "../../../data/nba/draft_history.json";
import { CARRYOVER, CARRYOVER_FACTS, EXPERIENCE_NOW } from "@/lib/experience";
import { assetsFor, type PickAsset } from "@/lib/pick-terms";
import { MARKET, MARKET_POINTS } from "@/lib/player-value";
import { FIXTURES, FORECAST_SEED, KNOWN, MODEL, TEAMS_NOW } from "@/lib/season";

/**
 * Draft picks (docs/evals/draft-value-v0.md): who owns what, where each pick should land, and
 * what it's worth. The app joins data and calls the models; the rules are in cba-rules
 * (lottery, order, pick terms, Stepien) and the model in player-model (slot curve, records in
 * later seasons, the draft simulation).
 */

export const PICKS_SOURCE = {
  name: picksData.source,
  url: picksData.sourceUrl,
  asOf: picksData.asOf,
};
export const PICKS = picksData.picks as unknown as DraftPick[];
export const YEARS: number[] = picksData.years;
export const DRAFT_YEAR = YEARS[0]!;
const RUNS = 2000;

// The slot curve, priced at today's market.
const gs = MARKET_POINTS.map((p) => p.gameScore).sort((a, b) => b - a);
/** Game Score per game of about the 150th best player (five a team) and the 240th (eight). */
export const STARTER_GS = gs[149] ?? 10;
export const ROTATION_GS = gs[239] ?? 7;
export const CURVE = draftValueCurve(historyData.picks as unknown as HistoryPick[], {
  worth: (g) => MARKET.at(g),
  salary: (pick, year) =>
    pick <= 30 ? rookieContract(pick, L).salaries[year]! : minimumSalary(year, L),
  guaranteed: (pick, year) => pick <= 30 && year < 2,
  starter: STARTER_GS,
  rotation: ROTATION_GS,
});
export const valueAt = (slot: number) => CURVE[slot - 1]?.surplus ?? 0;
export const HISTORY_DRAFTS = historyData.drafts as [number, number];

// Records in later seasons: margin and roster experience (lib/experience), with the backtest
// against win% alone.
export { CARRYOVER };
export const CARRYOVER_BACKTEST = [1, 2, 3, 4].map((lag) => ({
  lag,
  ...backtestCarryover(CARRYOVER_FACTS, lag),
}));
/** Each team's roster experience this season, in TEAMS_NOW order (the league average if unknown). */
export const EXPERIENCE = TEAMS_NOW.map(
  (t) => EXPERIENCE_NOW[t.code]?.years ?? CARRYOVER[0]!.meanExperience,
);

let sim: ReturnType<typeof simulateDrafts> | undefined;
/** Every draft through 2033, played out RUNS times from this season's forecast. */
export function draftSim() {
  if (sim) return sim;
  const season: SeasonRun[] = [];
  simulateRest(TEAMS_NOW, FIXTURES, MODEL, {
    runs: RUNS,
    seed: FORECAST_SEED,
    ...KNOWN,
    onRun: (r) =>
      season.push({ wins: [...r.wins], place: [...r.place], strength: [...r.strength] }),
  });
  sim = simulateDrafts({
    teams: TEAMS_NOW,
    season,
    carryover: CARRYOVER,
    experience: EXPERIENCE,
    years: YEARS,
    picks: PICKS,
    value: valueAt,
    playIn: (h, a) => winProbability(h, a, MODEL.edge, winSpread(MODEL)),
    seed: FORECAST_SEED,
  });
  return sim;
}

const key = (p: { year: number; round: number; original: string }) =>
  `${p.year}-${p.round}-${p.original}`;
let outlookMap: Map<string, PickOutlook> | undefined;
export function outlookOf(p: { year: number; round: number; original: string }) {
  outlookMap ??= new Map(draftSim().picks.map((o) => [key(o), o]));
  return outlookMap.get(key(p))!;
}

let assetMap: Record<string, PickAsset[]> | undefined;
/** What each team holds, grouped as it would trade them (a swap or a pool is one asset). */
export function assetsOf(code: string): PickAsset[] {
  assetMap ??= assetsFor(
    PICKS,
    outlookOf,
    TEAMS_NOW.map((t) => t.code),
  );
  return assetMap[code] ?? [];
}

/** Picks a team will or may make, for the Stepien rule. */
export const holdingsOf = (code: string): Holding[] =>
  assetsOf(code).flatMap((a) =>
    a.kind === "swapRight"
      ? []
      : [{ year: a.year, round: a.round, original: a.original, sure: a.sure }],
  );

/** A team's own picks that now belong (or may belong) to someone else. */
export function owedOut(code: string) {
  return PICKS.filter((p) => p.original === code).flatMap((p) => {
    const o = outlookOf(p);
    const away = o.holders.filter((h) => h.team !== code);
    if (!away.length && p.terms.type !== "forfeited") return [];
    return [{ pick: p, outlook: o, away, keep: o.holders.find((h) => h.team === code)?.p ?? 0 }];
  });
}

/**
 * For each of the team's own firsts it still holds outright: can it be traded today without
 * breaking the Stepien rule, and if not, why.
 */
export function tradableFirsts(code: string) {
  const holds = holdingsOf(code);
  return YEARS.map((year) => {
    const pick = PICKS.find((p) => p.year === year && p.round === 1 && p.original === code)!;
    const mine = assetsOf(code).find(
      (a) => a.kind === "pick" && a.year === year && a.round === 1 && a.original === code,
    );
    const blocked = untradable(pick, code);
    if (blocked) return { year, status: "blocked" as const, why: blocked };
    if (!mine) return { year, status: "gone" as const, why: "Already traded or owed." };
    const after = holds.filter((h) => !(h.year === year && h.round === 1 && h.original === code));
    const v = checkStepien(holds, after, YEARS);
    return v.status === "legal"
      ? { year, status: "open" as const, why: "Can be traded on its own." }
      : { year, status: "stepien" as const, why: v.explanation };
  });
}

export function draftSummary(code: string) {
  const assets = assetsOf(code);
  const firsts = assets.filter((a) => a.round === 1 && a.kind === "pick");
  const seconds = assets.filter((a) => a.round === 2 && a.kind === "pick");
  const sum = (as: PickAsset[]) => as.reduce((s, a) => s + a.value, 0);
  return {
    value: sum(assets),
    firstsValue: sum(firsts),
    secondsValue: sum(seconds),
    firsts: firsts.reduce((s, a) => s + a.p, 0),
    seconds: seconds.reduce((s, a) => s + a.p, 0),
    extraFirsts: firsts.filter((a) => a.original !== code).length,
    owedFirsts: owedOut(code).filter((o) => o.pick.round === 1).length,
  };
}

/** Every team's draft capital, most first. */
export function portfolio() {
  return TEAMS_NOW.map((t) => ({ code: t.code, ...draftSummary(t.code) })).sort(
    (a, b) => b.value - a.value,
  );
}

export const LOTTERY = lotteryOdds();

/** This season's draft, round 1, in projected order (by each original team's expected slot). */
export function board() {
  return PICKS.filter((p) => p.year === DRAFT_YEAR && p.round === 1)
    .map((p) => ({ pick: p, outlook: outlookOf(p) }))
    .sort((a, b) => a.outlook.expectedSlot - b.outlook.expectedSlot);
}

/** Slot odds for client tools: [team][year] = [round 1, round 2] probabilities by slot. */
export const slotOdds = () => draftSim().slotOdds;
export const curveValues = () => CURVE.map((c) => c.surplus);
