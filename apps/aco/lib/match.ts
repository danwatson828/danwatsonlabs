import { DEFAULT_OFFSET, runScenario, type GrossModel, type Levers } from "@dwl/mssp-rules";
import type { ScenarioBaseline } from "@dwl/mssp-rules";
import { metricOf, presetRate, standing, type MetricKey, type Row } from "./performance";

export const LEVERS: { key: keyof Levers & string; metric: MetricKey }[] = [
  { key: "admissions", metric: "admissions" },
  { key: "snfStays", metric: "snf_discharges" },
  { key: "snfLengthOfStay", metric: "snf_length_of_stay" },
  { key: "edVisits", metric: "ed_not_admitted" },
];

export interface Match {
  /** Net savings change if it matched the best rate in the group on every lever. */
  net: number;
  gaps: { metric: MetricKey; best: Row; change: number; gross: number }[];
}

/** What each lever is worth at the best rate among these ACOs. Already-best levers are left out. */
export function matchBest(
  me: Row,
  group: Row[],
  baseline: ScenarioBaseline,
  ed: { estimate: number; se: number },
  observed: GrossModel[],
): Match {
  const options = { ed, observed, offset: DEFAULT_OFFSET, draws: 1 };
  const gaps = LEVERS.flatMap(({ key, metric }) => {
    const mine = me.value[metric];
    const best = group
      .filter((r) => r.value[metric] !== null)
      .reduce<Row | null>((a, b) => (a && a.value[metric]! <= b.value[metric]! ? a : b), null);
    if (!mine || !best || best.id === me.id || best.value[metric]! >= mine) return [];
    const change = best.value[metric]! / mine - 1;
    const gross = -runScenario(baseline, { [key]: change }, options).spendChange;
    return [{ key, metric, best, change, gross }];
  });
  const levers = Object.fromEntries(gaps.map((g) => [g.key, g.change])) as Levers;
  return {
    net: gaps.length ? runScenario(baseline, levers, options).change : 0,
    gaps: gaps.map(({ metric, best, change, gross }) => ({ metric, best, change, gross })),
  };
}

export interface Reach {
  net: number;
  /** The same if gross savings moved as they have across ACOs. Null when no gap it covers. */
  observed: number | null;
  /** Levers it is behind on, largest gross first. */
  gaps: { metric: MetricKey; change: number; gross: number }[];
}

/**
 * Net savings change if every lever below its peers' 75th percentile reached it: the ACO page's
 * default. Null when there are too few peers to rank any lever.
 */
export const reachTopQuarter = (
  me: Row,
  peers: Row[],
  baseline: ScenarioBaseline,
  ed: { estimate: number; se: number },
  observed: GrossModel[],
): Reach | null => reachPreset(me, peers, baseline, ed, observed, 75);

/** The same at any of the ACO page's presets: the peer median, top quarter or best tenth. */
export function reachPreset(
  me: Row,
  peers: Row[],
  baseline: ScenarioBaseline,
  ed: { estimate: number; se: number },
  observed: GrossModel[],
  percentile: 50 | 75 | 90,
): Reach | null {
  const options = { ed, observed, offset: DEFAULT_OFFSET, draws: 1 };
  let ranked = 0;
  const gaps = LEVERS.flatMap(({ key, metric }) => {
    const s = standing(me, peers, metricOf(metric));
    if (!s) return [];
    ranked++;
    const change = s.value === 0 ? 0 : presetRate(s, percentile) / s.value - 1;
    if (change >= 0) return [];
    const gross = -runScenario(baseline, { [key]: change }, options).spendChange;
    return [{ key, metric, change, gross }];
  });
  if (ranked === 0) return null;
  const levers = Object.fromEntries(gaps.map((g) => [g.key, g.change])) as Levers;
  const result = runScenario(baseline, levers, options);
  return {
    net: result.change,
    observed: result.observed && result.observed.net - result.baseline.netSavings,
    gaps: gaps
      .map(({ metric, change, gross }) => ({ metric, change, gross }))
      .sort((a, b) => b.gross - a.gross),
  };
}

/**
 * The smaller of the upside against similar contracts and against similar patients. Either alone
 * can credit an ACO with a gap that is really about who it serves or what it signed. Null unless
 * both can be figured.
 */
export const fairReach = (contract: Reach | null, patients: Reach | null): Reach | null =>
  contract && patients ? (patients.net <= contract.net ? patients : contract) : null;
