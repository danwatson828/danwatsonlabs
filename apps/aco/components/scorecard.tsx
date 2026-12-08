import Link from "next/link";
import type { ReactNode } from "react";
import { careMetric, NETWORK, showCare, SPEND_PARTS } from "@/lib/care";
import type { CareContext, CareRow } from "@/lib/care-data";
import { count, dollars } from "@/lib/format";
import { careHeadline, vsText } from "@/lib/care-text";
import { bandOf, ordinal } from "@/lib/performance";
import { Spark } from "./spark";

const TONE = { good: "text-accent", bad: "text-low", plain: "text-muted-foreground" };

/** The use measures a reader asks about first. */
const GLANCE = [
  "admissions",
  "ed_visits",
  "ed_visits_admitted",
  "readmissions",
  "snf_discharges",
  "primary_care_visits",
];

/** A percentile on a line, small enough for half a phone screen. */
function MiniStrip({ percentile, judged }: { percentile: number; judged: boolean }) {
  const band = bandOf(percentile);
  const dot = !judged
    ? "bg-muted-foreground"
    : band === "bottom"
      ? "bg-low"
      : band === "top"
        ? "bg-accent"
        : "bg-ink";
  return (
    <span className="flex items-center gap-2">
      <span
        className="relative block h-1.5 flex-1 rounded-full bg-slot-border/60"
        aria-hidden="true"
      >
        <span
          className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background ${dot}`}
          style={{ left: `${Math.min(97, Math.max(3, percentile))}%` }}
        />
      </span>
      <span className="shrink-0 text-xs text-subtle tabular-nums">{ordinal(percentile)} pctl</span>
    </span>
  );
}

function Tile({
  label,
  value,
  unit,
  note,
  tone = "plain",
  percentile,
  judged = true,
  spark,
}: {
  label: string;
  value: string;
  unit?: string;
  note?: string | null;
  tone?: "good" | "bad" | "plain";
  percentile?: number | null;
  judged?: boolean;
  spark?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-card border p-3 sm:p-4">
      <dt className="text-footer text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="font-serif text-xl text-ink tabular-nums sm:text-2xl">{value}</span>
        {unit && <span className="text-xs text-subtle">{unit}</span>}
      </dd>
      {note && <dd className={`text-xs font-semibold sm:text-footer ${TONE[tone]}`}>{note}</dd>}
      {percentile != null && (
        <dd className="mt-2 text-footer">
          <MiniStrip percentile={percentile} judged={judged} />
        </dd>
      )}
      {spark && <dd className="mt-auto pt-3">{spark}</dd>}
    </div>
  );
}

function Head({ title, href, cta }: { title: string; href: string; cta: string }) {
  return (
    <div className="mt-12 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
      <h2 className="font-serif text-heading text-ink">{title}</h2>
      <Link
        href={href}
        className="text-link font-semibold text-accent underline-offset-4 hover:underline"
      >
        {cta} →
      </Link>
    </div>
  );
}

const SHORT: Record<string, string> = {
  admissions: "Hospital stays",
  ed_visits: "ER visits",
  ed_visits_admitted: "ER visits ending in a stay",
  readmissions: "Back within 30 days",
  snf_discharges: "Nursing-facility stays",
  primary_care_visits: "Primary care from a PCP",
};

/** Care use, spending, patients and network at a glance, against every ACO that year. */
export function Scorecard({
  ctx,
  careHref,
  peopleHref,
  assigned,
  target,
  states,
}: {
  ctx: CareContext;
  careHref: string;
  peopleHref: string;
  assigned: number;
  /** The spending target per person-year: total benchmark ÷ person-years. */
  target: number;
  states: string[] | null;
}) {
  const row = (key: string) => ctx.metrics.find((m) => m.key === key);
  const stat = (r: CareRow | undefined) => r?.stats.all;
  const share = (key: string) => ctx.population.find((p) => p.key === key);
  const pct = (n: number | null | undefined) => (n == null ? "–" : `${Math.round(n * 100)}%`);
  const net = (key: string) => ctx.network.find((n) => n.key === key);

  const spend = ctx.spend;
  const gaps = spend.parts
    .flatMap((p) => {
      const t = p.typical.all;
      return p.value === null || !t ? [] : [{ key: p.key, gap: p.value - t }];
    })
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  const biggest = gaps[0];
  const biggestLabel = biggest && SPEND_PARTS.find((p) => p.key === biggest.key)!.label;
  const older = [share("75_84")?.value, share("85_plus")?.value];
  const olderShare = older.every((v) => v != null) ? older[0]! + older[1]! : null;
  const olderTypical = [share("75_84")?.typical.all, share("85_plus")?.typical.all];
  const olderMedian = olderTypical.every((v) => v != null)
    ? olderTypical[0]! + olderTypical[1]!
    : null;
  const riskChange = ctx.risk.score && ctx.risk.by3 ? ctx.risk.score / ctx.risk.by3 - 1 : null;
  const signedPct = (n: number) => `${n >= 0 ? "+" : "−"}${(Math.abs(n) * 100).toFixed(1)}%`;

  return (
    <>
      <Head title="Care use at a glance" href={careHref} cta="All care use" />
      <p className="mt-2 max-w-3xl">{careHeadline(ctx, "all")}</p>
      <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {GLANCE.flatMap((key) => {
          const r = row(key);
          if (!r) return [];
          const m = careMetric(key);
          const s = stat(r);
          const vs = vsText(s?.vsMedian ?? null, m.better);
          return [
            <Tile
              key={key}
              label={SHORT[key]!}
              value={r.value === null ? "–" : showCare(m.format, r.value)}
              unit={m.format === "rate" ? "per 1,000" : undefined}
              note={
                s?.median != null && vs
                  ? `${vs.text === "about the median" ? "About" : vs.text.replace(" the median", "")} the median of ${showCare(m.format, s.median)}`
                  : null
              }
              tone={vs?.tone}
              percentile={s?.percentile}
              judged={m.better !== null}
              spark={
                r.series.filter((p) => p.value !== null).length > 1 ? (
                  <Spark points={r.series} current={String(ctx.year)} height={30} />
                ) : undefined
              }
            />,
          ];
        })}
      </dl>
      <p className="mt-2 text-footer text-subtle">
        Rates per 1,000 people a year, against all ACOs. The dot is its percentile; right is better
        where lower use is clearly better. Lines: this ACO since 2014 (solid) and the typical ACO
        (dashed).
      </p>

      <Head title="Spending" href={`${careHref}#money`} cta="By setting" />
      <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile
          label="Spent per person"
          value={spend.total === null ? "–" : dollars(spend.total)}
          note={
            spend.total !== null && spend.totalTypical.all
              ? `Median ACO ${dollars(spend.totalTypical.all)}`
              : null
          }
        />
        <Tile
          label="Its target per person"
          value={dollars(target)}
          note={
            spend.total !== null
              ? `${dollars(Math.abs(target - spend.total))} ${spend.total <= target ? "under" : "over"}`
              : null
          }
          tone={spend.total !== null && spend.total <= target ? "good" : "bad"}
        />
        {biggest && (
          <Tile
            label="Biggest gap from the median ACO"
            value={`${biggest.gap >= 0 ? "+" : "−"}${dollars(Math.abs(biggest.gap))}`}
            unit="a person"
            note={biggestLabel}
            tone={biggest.gap > 0 ? "bad" : "good"}
          />
        )}
      </dl>

      <Head title="Who it serves" href={`${careHref}#people`} cta="Full mix" />
      <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Patients"
          value={count(assigned)}
          note={states?.length ? `In ${states.join(", ")}` : "Area not published"}
        />
        <Tile
          label="Age 75 or older"
          value={pct(olderShare)}
          note={olderMedian !== null ? `Median ACO ${pct(olderMedian)}` : null}
        />
        <Tile
          label="On Medicare and Medicaid"
          value={pct(share("dual")?.value)}
          note={
            share("dual")?.typical.all != null
              ? `Median ACO ${pct(share("dual")!.typical.all)}`
              : null
          }
        />
        <Tile
          label="Risk score"
          value={ctx.risk.score === null ? "–" : ctx.risk.score.toFixed(2)}
          unit="1.00 = national"
          note={riskChange === null ? null : `${signedPct(riskChange)} since its benchmark years`}
        />
      </dl>
      <p className="mt-2 text-footer">
        <Link
          href={peopleHref}
          className="font-semibold text-accent underline-offset-4 hover:underline"
        >
          Rank it against the ACOs with the most similar patients →
        </Link>
      </p>

      <Head title="Its network" href={`${careHref}#network`} cta="All of it" />
      <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {["pcp", "specialists", "people_per_pcp", "hospitals"].map((key) => {
          const f = NETWORK.find((n) => n.key === key)!;
          const r = net(key)!;
          const s = r.stats.all;
          const show = (n: number) => (f.format === "ratio" ? n.toFixed(0) : count(n));
          return (
            <Tile
              key={key}
              label={f.label}
              value={r.value === null ? "–" : show(r.value)}
              note={s?.median != null ? `Median ACO ${show(s.median)}` : null}
            />
          );
        })}
      </dl>
      <p className="mt-2 text-footer text-subtle">
        Source: CMS PY{ctx.year} results file (ADM, P_EDV_Vis, P_EDV_Vis_HOSP, P_SNF_ADM,
        P_EM_PCP_Vis, CapAnn_*, ABtotBnchmk, N_Ben_*, Perc_Dual, CMS_HCC_RiskScore_*, N_PCP, N_Spec,
        N_Hosp) and quality file (Measure_479). Risk score: each enrollment type&apos;s CMS-HCC
        score weighted by person-years.
      </p>
    </>
  );
}
