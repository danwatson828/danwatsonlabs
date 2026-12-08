import type { BasisKey, CareContext } from "./care-data";

/** How far from the median, in words and a tone. Within 3% reads as "about the same". */
export function vsText(
  vs: number | null,
  better: "higher" | "lower" | null,
): { text: string; tone: "good" | "bad" | "plain" } | null {
  if (vs === null || !Number.isFinite(vs)) return null;
  const pct = Math.round(Math.abs(vs) * 100);
  if (pct < 3) return { text: "about the median", tone: "plain" };
  const text = `${pct}% ${vs < 0 ? "below" : "above"} the median`;
  if (better === null) return { text, tone: "plain" };
  const good = better === "lower" ? vs < 0 : vs > 0;
  return { text, tone: good ? "good" : "bad" };
}

/** Phrases for the one-line takeaway. */
const SAID: Record<string, { noun: string; kind: "count" | "length" | "level" }> = {
  admissions: { noun: "hospital stays", kind: "count" },
  ed_visits: { noun: "ER visits", kind: "count" },
  ed_visits_admitted: { noun: "ER visits ending in a stay", kind: "count" },
  readmissions: { noun: "readmission rate", kind: "level" },
  snf_discharges: { noun: "nursing-facility stays", kind: "count" },
  snf_length_of_stay: { noun: "nursing-facility stays", kind: "length" },
  snf_payment_per_stay: { noun: "cost per nursing-facility stay", kind: "level" },
};

function phrase(key: string, vs: number): string {
  const s = SAID[key]!;
  const p = Math.round(Math.abs(vs) * 100);
  const lower = vs < 0;
  if (s.kind === "count") return `${p}% ${lower ? "fewer" : "more"} ${s.noun}`;
  if (s.kind === "length") return `${p}% ${lower ? "shorter" : "longer"} ${s.noun}`;
  return `a ${p}% ${lower ? "lower" : "higher"} ${s.noun}`;
}

/** The takeaway: the two biggest gaps each way on the measures where lower is better. */
export function careHeadline(ctx: CareContext, basis: BasisKey): string {
  const against = `Against ${ctx.bases.find((b) => b.key === basis)?.against ?? "other ACOs"}`;
  const gaps = ctx.metrics
    .filter((m) => m.key in SAID)
    .flatMap((m) => {
      const vs = m.stats[basis]?.vsMedian;
      return vs === null || vs === undefined || Math.abs(vs) < 0.05 ? [] : [{ key: m.key, vs }];
    });
  // One phrase per noun: nursing-facility stays can be fewer and longer, but not said twice.
  const best = gaps.filter((g) => g.vs < 0).sort((a, b) => a.vs - b.vs);
  const worst = gaps.filter((g) => g.vs > 0).sort((a, b) => b.vs - a.vs);
  const good = best.slice(0, 2).map((g) => phrase(g.key, g.vs));
  const bad = worst.slice(0, 2).map((g) => phrase(g.key, g.vs));
  if (!good.length && !bad.length)
    return `${against}, it's within 5% on hospital, ER and nursing-facility use.`;
  const join = (xs: string[]) => xs.join(" and ");
  if (good.length && bad.length) return `${against}: ${join(good)}, but ${join(bad)}.`;
  return `${against}: ${join(good.length ? good : bad)}.`;
}
