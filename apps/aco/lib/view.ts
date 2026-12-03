import {
  CRITERIA,
  DEFAULT_CRITERIA,
  METRICS,
  type Basis,
  type Criterion,
  type MetricKey,
} from "./performance";

export interface View {
  basis: Basis;
  criteria: Criterion[];
  metric: MetricKey | null;
}
const BASES: Basis[] = ["contract", "patients", "modeled"];
type Patch = Record<string, string | null>;

/** What a shared link asks for. Anything it doesn't recognize falls back to the default. */
export function parseView(q: URLSearchParams, available: Record<Basis, boolean>): View {
  const basis = BASES.find((b) => b === q.get("basis") && available[b]) ?? "contract";
  const asked = q.get("peers")?.split(",");
  const known = CRITERIA.map((c) => c.key).filter((k) => asked?.includes(k));
  const criteria = !asked
    ? DEFAULT_CRITERIA
    : known.length > 0 || asked.includes("all")
      ? known
      : DEFAULT_CRITERIA;
  return { basis, criteria, metric: METRICS.find((m) => m.key === q.get("metric"))?.key ?? null };
}

/** Defaults are left out, so a link says only what was changed. */
export function viewPatch(change: Partial<View>): Patch {
  const out: Patch = {};
  if (change.basis) out.basis = change.basis === "contract" ? null : change.basis;
  if (change.criteria) {
    const same =
      change.criteria.length === DEFAULT_CRITERIA.length &&
      DEFAULT_CRITERIA.every((c) => change.criteria!.includes(c));
    out.peers = same ? null : change.criteria.length ? change.criteria.join(",") : "all";
  }
  if (change.metric !== undefined) out.metric = change.metric;
  return out;
}
