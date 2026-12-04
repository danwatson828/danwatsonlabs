"use client";

import { useState } from "react";
import { Input } from "@dwl/ui/components/input";
import { defaultPlans, payoff, RN_PAY, type CostPlan } from "@/lib/costs";
import { compactDollars, count, dollars, percent, signed } from "@/lib/format";

type Field = keyof Omit<CostPlan, "people">;
const FIELDS: { key: Field; label: string; step: number }[] = [
  { key: "staff", label: "Care managers, full-time", step: 0.5 },
  { key: "staffCost", label: "Cost per care manager, a year", step: 1000 },
  { key: "perPersonMonth", label: "Software or AI, per person a month", step: 0.25 },
  { key: "annualFees", label: "Other fees, a year", step: 1000 },
  { key: "setup", label: "One-time setup", step: 10_000 },
  { key: "years", label: "Spread setup over, years", step: 1 },
];

const PLANS = [
  {
    key: "staffLed",
    title: "Staff-led",
    note: "Care managers do the outreach and follow-up themselves.",
  },
  {
    key: "assisted",
    title: "Software- or AI-assisted",
    note: "Tools find who needs a call and handle routine follow-up, so half the staff covers the same people.",
  },
] as const;

const months = (m: number | null) =>
  m === null
    ? "Never, at this gain"
    : m === 0
      ? "From the start"
      : m < 1
        ? "Under a month"
        : `${Math.ceil(m)} months`;

const roiText = (r: number | null) => (r === null ? "–" : signed(percent(r, 0), r));

/**
 * Whether the work behind the levers pays for itself, two ways. The gain comes from the program's
 * rules; the costs are the reader's, starting from labelled defaults.
 */
export function Costs({
  gain,
  low,
  high,
  people,
}: {
  /** Extra the ACO would keep a year at the chosen targets. */
  gain: number;
  low: number;
  high: number;
  people: number;
}) {
  const defaults = defaultPlans(people);
  const [plans, setPlans] = useState(defaults);
  const set = (plan: keyof typeof defaults, key: Field, value: string) =>
    setPlans((p) => ({ ...p, [plan]: { ...p[plan], [key]: Math.max(0, Number(value) || 0) } }));

  const results = PLANS.map((p) => ({
    ...p,
    plan: plans[p.key],
    mid: payoff(gain, plans[p.key]),
    low: payoff(low, plans[p.key]),
    high: payoff(high, plans[p.key]),
  }));
  const better =
    gain > 0 && results[0]!.mid.net !== results[1]!.mid.net
      ? results[0]!.mid.net > results[1]!.mid.net
        ? results[0]!
        : results[1]!
      : null;

  return (
    <section className="mt-16" aria-labelledby="costs">
      <h2 id="costs" className="font-serif text-heading text-ink">
        What the work would cost
      </h2>
      <p className="mt-2 max-w-3xl">
        Moving these numbers takes people, tools or both. Here are two ways to staff it, sized to
        this ACO (about {count(people)} people a year). Change any input to match a real plan.
      </p>

      <p className="mt-6 text-lead" aria-live="polite">
        {gain > 0 ? (
          <>
            At these targets the ACO would keep{" "}
            <strong className="text-ink">{compactDollars(gain)}</strong> more a year
            {low !== high && (
              <span className="text-muted-foreground">
                {" "}
                (range {compactDollars(low)} to {compactDollars(high)})
              </span>
            )}
            .{" "}
            {better &&
              (better.mid.net > 0
                ? `${better.title} leaves more of it, ${compactDollars(better.mid.net)} after costs.`
                : "Neither plan pays for itself at these inputs.")}
          </>
        ) : (
          "At these targets the ACO wouldn't keep any more, so no plan pays for itself. Raise a target above."
        )}
      </p>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {results.map((r) => (
          <div
            key={r.key}
            className={`rounded-card border p-6 ${better?.key === r.key && r.mid.net > 0 ? "border-accent" : ""}`}
          >
            <h3 className="font-serif text-2xl text-ink">{r.title}</h3>
            <p className="mt-1 text-footer text-muted-foreground">{r.note}</p>

            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-y py-5 tabular-nums">
              <div>
                <dt className="text-footer text-muted-foreground">Cost a year</dt>
                <dd className="font-serif text-2xl text-ink">{compactDollars(r.mid.cost)}</dd>
              </div>
              <div>
                <dt className="text-footer text-muted-foreground">Kept after costs</dt>
                <dd className={`font-serif text-2xl ${r.mid.net < 0 ? "text-low" : "text-ink"}`}>
                  {signed(compactDollars(r.mid.net), r.mid.net)}
                </dd>
              </div>
              <div>
                <dt className="text-footer text-muted-foreground">Return on cost</dt>
                <dd className="text-ink">
                  <span className="font-serif text-2xl">{roiText(r.mid.roi)}</span>
                  {low !== high && r.low.roi !== null && r.high.roi !== null && (
                    <span className="block text-footer text-muted-foreground">
                      {roiText(r.low.roi)} to {roiText(r.high.roi)}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-footer text-muted-foreground">Setup paid back</dt>
                <dd className="text-ink">{months(r.mid.paybackMonths)}</dd>
              </div>
            </dl>
            {r.mid.costShare !== null && (
              <p className="mt-3 text-sm">
                {r.mid.costShare >= 1
                  ? `Costs more than the gain. The levers would need to deliver ${percent(r.mid.costShare, 0)} of these targets to break even.`
                  : `Breaks even if the levers deliver ${percent(r.mid.costShare, 0)} of these targets.`}
              </p>
            )}

            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold text-accent">
                Edit the inputs
              </summary>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {FIELDS.map((f) => (
                  <label key={f.key} className="text-footer font-medium text-ink">
                    {f.label}
                    <Input
                      type="number"
                      min={0}
                      step={f.step}
                      value={r.plan[f.key]}
                      onChange={(e) => set(r.key, f.key, e.target.value)}
                      className="mt-1"
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPlans((p) => ({ ...p, [r.key]: defaults[r.key] }))}
                className="mt-3 text-sm font-semibold text-accent underline-offset-4 hover:underline"
              >
                Back to the defaults
              </button>
            </details>
          </div>
        ))}
      </div>

      <p className="mt-4 max-w-3xl text-footer text-subtle">
        None of these costs are in CMS&apos;s files. A care manager defaults to the median pay of a
        registered nurse, {dollars(RN_PAY)} (BLS Occupational Outlook Handbook, May 2024), plus 30%
        for benefits. One care manager per 1,000 people, the software price and its setup are my
        placeholders, not quotes. The gain is what the ACO would keep under the program&apos;s rules
        if the numbers move. Whether a given program moves them is the question these figures
        can&apos;t answer.
      </p>
    </section>
  );
}
