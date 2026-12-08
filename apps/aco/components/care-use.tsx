"use client";

import { useState } from "react";
import {
  CARE_METRICS,
  GROUPS,
  NETWORK,
  POPULATION,
  showCare,
  SPEND_PARTS,
  type CareMetric,
  type CareStat,
} from "@/lib/care";
import type { BasisKey, CareContext, CareRow, ShareRow } from "@/lib/care-data";
import { count, dollars } from "@/lib/format";
import { careHeadline, vsText } from "@/lib/care-text";
import { PercentileStrip } from "./percentile-strip";
import { Spark } from "./spark";

const TONE = { good: "text-accent", bad: "text-low", plain: "text-muted-foreground" };

const REASON: Record<string, string> = {
  suppressed: "Not published: CMS hides small groups",
  not_applicable: "Doesn't apply to this ACO",
  not_available: "Not published by CMS",
};
const reasonText = (r: string | null) =>
  r ? (REASON[r] ?? "Not published by CMS") : "Not published";

function Stat({ stat, metric }: { stat: CareStat | undefined; metric: CareMetric }) {
  if (!stat || stat.median === null)
    return <p className="mt-2 text-footer text-subtle">Too few others to compare.</p>;
  const vs = vsText(stat.vsMedian, metric.better);
  return (
    <>
      <p className="mt-1 text-footer">
        <span className="text-muted-foreground">Median {showCare(metric.format, stat.median)}</span>
        {vs && <span className={`ml-2 font-semibold ${TONE[vs.tone]}`}>{vs.text}</span>}
      </p>
      {stat.percentile !== null && (
        <div className="mt-2 text-footer">
          <PercentileStrip percentile={stat.percentile} judged={metric.better !== null} />
        </div>
      )}
    </>
  );
}

function MetricCard({
  row,
  metric,
  basis,
  year,
}: {
  row: CareRow;
  metric: CareMetric;
  basis: BasisKey;
  year: number;
}) {
  const known = row.series.filter((p) => p.value !== null).length;
  return (
    <li className="rounded-card border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-ink">{metric.label}</h3>
          <p className="text-footer text-subtle">{metric.unit}</p>
        </div>
        <p className="shrink-0 font-serif text-2xl text-ink tabular-nums">
          {row.value === null ? "–" : showCare(metric.format, row.value)}
        </p>
      </div>
      {row.value === null ? (
        <p className="mt-2 text-footer text-subtle">{reasonText(row.reason)}</p>
      ) : (
        <Stat stat={row.stats[basis]} metric={metric} />
      )}
      {row.expected !== null && (
        <p className="mt-2 text-footer text-muted-foreground">
          For people like its own, a patient-mix model expects{" "}
          <span className="font-semibold text-ink">{showCare(metric.format, row.expected)}</span>.
        </p>
      )}
      {row.market !== null && (
        <p className="mt-2 text-footer text-muted-foreground">
          ACOs with patients and a market like its own use{" "}
          <span className="font-semibold text-ink">{showCare(metric.format, row.market)}</span>.
        </p>
      )}
      {row.caveat && <p className="mt-2 text-footer text-low">{row.caveat}</p>}
      {known > 1 && (
        <div className="mt-3">
          <Spark points={row.series} current={String(year)} height={36} />
          <p className="mt-1 flex justify-between text-xs text-subtle">
            <span>{row.series.find((p) => p.value !== null)?.label}</span>
            <span>Solid: this ACO · dashed: typical ACO</span>
            <span>{row.series.at(-1)?.label}</span>
          </p>
        </div>
      )}
    </li>
  );
}

function ShareBar({ value, typical, max }: { value: number; typical: number | null; max: number }) {
  return (
    <span className="relative block h-2.5 rounded-full bg-slot-border/50" aria-hidden="true">
      <span
        className="absolute inset-y-0 left-0 rounded-full bg-accent"
        style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
      />
      {typical !== null && (
        <span
          className="absolute -inset-y-1 w-0.5 bg-ink"
          style={{ left: `${Math.min(100, (typical / max) * 100)}%` }}
        />
      )}
    </span>
  );
}

const pct = (n: number) => `${n < 0.1 && n > 0 ? (n * 100).toFixed(1) : Math.round(n * 100)}%`;

function Population({ rows, basis }: { rows: ShareRow[]; basis: BasisKey }) {
  const groups = [...new Set(POPULATION.map((p) => p.group))];
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {groups.map((g) => {
        const items = POPULATION.filter((p) => p.group === g).map((p) => ({
          p,
          row: rows.find((r) => r.key === p.key)!,
        }));
        const max = Math.max(
          0.05,
          ...items.flatMap(({ row }) => [row.value ?? 0, row.typical[basis] ?? 0]),
        );
        return (
          <div key={g} className="rounded-card border p-4">
            <h3 className="font-semibold text-ink">{g}</h3>
            <ul className="mt-3 space-y-3">
              {items.map(({ p, row }) => {
                const typical = row.typical[basis] ?? null;
                return (
                  <li key={p.key} className="text-footer">
                    <div className="flex justify-between gap-3">
                      <span className="text-ink">{p.label}</span>
                      <span className="shrink-0 tabular-nums">
                        <span className="font-semibold text-ink">
                          {row.value === null ? "–" : pct(row.value)}
                        </span>
                        {typical !== null && (
                          <span className="ml-2 text-subtle">median {pct(typical)}</span>
                        )}
                      </span>
                    </div>
                    {row.value === null ? (
                      <span className="text-subtle">{reasonText(row.reason)}</span>
                    ) : (
                      <span className="mt-1 block">
                        <ShareBar value={row.value} typical={typical} max={max} />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function Spending({ ctx, basis }: { ctx: CareContext; basis: BasisKey }) {
  const { spend } = ctx;
  const max = Math.max(1, ...spend.parts.flatMap((p) => [p.value ?? 0, p.typical[basis] ?? 0]));
  const totalTypical = spend.totalTypical[basis] ?? null;
  const vs =
    spend.total !== null && totalTypical ? vsText(spend.total / totalTypical - 1, "lower") : null;
  return (
    <div className="rounded-card border p-4 md:p-6">
      {spend.total !== null && (
        <p className="text-lead text-ink">
          <span className="font-serif text-2xl tabular-nums">{dollars(spend.total)}</span> per
          person a year
          {totalTypical !== null && (
            <span className="text-footer">
              {" "}
              <span className="text-muted-foreground">· median {dollars(totalTypical)}</span>
              {vs && <span className={`ml-2 font-semibold ${TONE[vs.tone]}`}>{vs.text}</span>}
            </span>
          )}
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {SPEND_PARTS.map((p) => {
          const row = spend.parts.find((r) => r.key === p.key)!;
          const typical = row.typical[basis] ?? null;
          return (
            <li key={p.key} className="text-footer">
              <div className="flex justify-between gap-3">
                <span className="text-ink">{p.label}</span>
                <span className="shrink-0 tabular-nums">
                  <span className="font-semibold text-ink">
                    {row.value === null ? "–" : dollars(row.value)}
                  </span>
                  {typical !== null && (
                    <span className="ml-2 text-subtle">median {dollars(typical)}</span>
                  )}
                </span>
              </div>
              {row.value !== null && (
                <span className="mt-1 block">
                  <ShareBar value={row.value} typical={typical} max={max} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-footer text-subtle">
        Bars: this ACO. Line: the median of the group above.{" "}
        {spend.ambulance !== null &&
          `Ambulance rides, ${dollars(spend.ambulance)} a person, are inside doctors, labs, tests, drugs. `}
        CMS caps each setting&apos;s outliers on its own, so the settings add to within a few
        percent of the total, not exactly.
      </p>
    </div>
  );
}

function Network({ ctx, basis }: { ctx: CareContext; basis: BasisKey }) {
  return (
    <>
      {ctx.kind && (
        <p className="max-w-3xl">
          {ctx.kind === "hospital"
            ? `${ctx.hospitalCount === 1 ? "One hospital takes" : `${count(ctx.hospitalCount)} hospitals take`} part in this ACO.`
            : "No hospital takes part: this ACO is built on physician practices and clinics."}
        </p>
      )}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {NETWORK.map((f) => {
          const row = ctx.network.find((r) => r.key === f.key)!;
          const stat = row.stats[basis];
          const show = (n: number) =>
            f.format === "ratio" ? n.toFixed(f.key === "people_per_pcp" ? 0 : 1) : count(n);
          return (
            <li key={f.key} className="rounded-card border p-4">
              <p className="text-footer text-muted-foreground">{f.label}</p>
              <p className="mt-1 font-serif text-2xl text-ink tabular-nums">
                {row.value === null ? "–" : show(row.value)}
              </p>
              {stat?.median != null && (
                <p className="text-footer text-subtle">
                  Median {show(stat.median)}
                  {stat.percentile !== null &&
                    ` · more than ${Math.round(stat.percentile)}% of them`}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Risk({ ctx, basis }: { ctx: CareContext; basis: BasisKey }) {
  const { risk } = ctx;
  if (risk.score === null) return null;
  const typical = risk.typical[basis] ?? null;
  const change = risk.by3 ? risk.score / risk.by3 - 1 : null;
  return (
    <div className="mt-6 grid gap-3 sm:grid-cols-2">
      <div className="rounded-card border p-4">
        <p className="text-footer text-muted-foreground">Risk score</p>
        <p className="mt-1 font-serif text-2xl text-ink tabular-nums">{risk.score.toFixed(2)}</p>
        <p className="text-footer text-subtle">
          1.00 is the national level{typical !== null && ` · median ${typical.toFixed(2)}`}
        </p>
        {risk.series.filter((p) => p.value !== null).length > 1 && (
          <div className="mt-3">
            <Spark points={risk.series} current={String(ctx.year)} height={32} />
          </div>
        )}
      </div>
      <div className="rounded-card border p-4">
        <p className="text-footer text-muted-foreground">Change since its benchmark years</p>
        <p className="mt-1 font-serif text-2xl text-ink tabular-nums">
          {change === null
            ? "–"
            : `${change >= 0 ? "+" : "−"}${(Math.abs(change) * 100).toFixed(1)}%`}
        </p>
        <p className="text-footer text-subtle">
          Higher scores raise the spending target. CMS caps how much they can (see Opportunity).
        </p>
      </div>
    </div>
  );
}

/** The Care use tab: every published use, spending, population and network figure, compared. */
export function CareUse({ ctx, source }: { ctx: CareContext; source: string }) {
  const [basis, setBasis] = useState<BasisKey>("all");
  const current = ctx.bases.find((b) => b.key === basis)!;
  const byKey = new Map(ctx.metrics.map((m) => [m.key, m]));
  const sections = [
    ...GROUPS.map((g) => ({ id: g.key, label: g.title })),
    { id: "money", label: "Spending" },
    { id: "people", label: "Who it serves" },
    { id: "network", label: "Its network" },
  ];

  return (
    <>
      <p className="max-w-3xl text-lead">{careHeadline(ctx, basis)}</p>

      <div className="mt-5 rounded-card bg-accent-soft p-4">
        <p className="text-footer font-semibold text-ink" id="basis-label">
          Compare with
        </p>
        <div role="radiogroup" aria-labelledby="basis-label" className="mt-2 flex flex-wrap gap-2">
          {ctx.bases.map((b) => (
            <button
              key={b.key}
              type="button"
              role="radio"
              aria-checked={b.key === basis}
              onClick={() => setBasis(b.key)}
              className={`h-9 rounded-full border px-4 text-footer font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                b.key === basis
                  ? "border-accent bg-accent text-accent-foreground"
                  : "bg-background text-ink hover:border-accent"
              }`}
            >
              {b.label} <span className="font-normal opacity-80">({b.n})</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-footer text-muted-foreground">
          {current.n} ACOs: {current.detail}. Percentiles put the best at 100 where lower or higher
          is clearly better; elsewhere they only say how many are below.
        </p>
      </div>

      <nav aria-label="On this tab" className="mt-5 flex flex-wrap gap-2">
        {sections.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="rounded-full border px-3 py-1 text-footer text-ink hover:border-accent"
          >
            {s.label}
          </a>
        ))}
      </nav>

      {GROUPS.map((g) => {
        const metrics = CARE_METRICS.filter((m) => m.group === g.key && byKey.get(m.key));
        return (
          <section key={g.key} id={g.key} className="mt-12 scroll-mt-32">
            <h2 className="font-serif text-heading text-ink">{g.title}</h2>
            <p className="mt-1 max-w-3xl text-muted-foreground">{g.intro}</p>
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {metrics.map((m) => (
                <MetricCard
                  key={m.key}
                  row={byKey.get(m.key)!}
                  metric={m}
                  basis={basis}
                  year={ctx.year}
                />
              ))}
            </ul>
          </section>
        );
      })}

      <section id="money" className="mt-12 scroll-mt-32">
        <h2 className="font-serif text-heading text-ink">Where the money goes</h2>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          Medicare spending per person a year, by where care happened.
        </p>
        <div className="mt-4">
          <Spending ctx={ctx} basis={basis} />
        </div>
      </section>

      <section id="people" className="mt-12 scroll-mt-32">
        <h2 className="font-serif text-heading text-ink">Who it serves</h2>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          Its assigned patients, beside the median of the group above. Older, sicker, disabled and
          dual-eligible patients use more care, so read the rates above with this in mind.
        </p>
        <div className="mt-4">
          <Population rows={ctx.population} basis={basis} />
        </div>
        <Risk ctx={ctx} basis={basis} />
      </section>

      <section id="network" className="mt-12 scroll-mt-32">
        <h2 className="font-serif text-heading text-ink">Its network</h2>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          Clinicians and sites on its certified participant list.
        </p>
        <div className="mt-4">
          <Network ctx={ctx} basis={basis} />
        </div>
      </section>

      <p className="mt-10 max-w-3xl text-footer text-subtle">
        Source: CMS {source}, PY{ctx.year}: ADM, ADM_S_Trm, ADM_Rehab, ADM_Psych, P_EDV_Vis,
        P_EDV_Vis_HOSP, P_SNF_ADM, SNF_LOS, SNF_PayperStay, P_EM_Total, P_EM_PCP_Vis, P_EM_SP_Vis,
        P_Nurse_Vis, P_FQHC_RHC_Vis, P_CT_VIS, P_MRI_VIS, CapAnn_*, N_Ben_*, Perc_Dual, Perc_LTI,
        N_AB_Year_*_PY, CMS_HCC_RiskScore_*, N_PCP, N_Spec, N_NP, N_PA, N_CNS, N_Hosp, N_CAH,
        N_FQHC, N_RHC; quality file Measure_479 and Measure_484. Definitions: CMS PY2024 data
        dictionary. Rates are per 1,000 person-years and not adjusted for patient mix except the two
        CMS measures, which CMS adjusts. Trend lines start in 2014; readmissions start in 2022. The
        patient-mix model is in docs/methods/aco-case-mix.md and is shown only where it passed.
        Nothing here is a cause or a forecast.
      </p>
    </>
  );
}
