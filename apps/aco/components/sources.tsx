"use client";

import Link from "next/link";
import { useState } from "react";
import type { CareStat } from "@/lib/care";
import type { BasisKey } from "@/lib/care-data";
import { dollars } from "@/lib/format";
import {
  ledgerOf,
  pieceAbout,
  pieceLabel,
  piecesOf,
  pointsOf,
  rateOf,
  signedPoints,
  twoPlaces,
  type PieceKey,
} from "@/lib/sources";
import type { SourcesContext, StatKey } from "@/lib/sources-data";
import { BasisPicker } from "./basis-picker";
import { PercentileStrip } from "./percentile-strip";
import { Tip } from "./tip";

const minus = (s: string) => s.replace("-", "−");
const pts = signedPoints;
const rate = (v: number) => minus(`${(v * 100).toFixed(1)}%`);
const growth = (v: number) => `${signedPoints(v)}%`;
const perDollar = (v: number) => `$${v.toFixed(2)}`;
const score = (v: number) => v.toFixed(2);
const signedDollars = (v: number) => (v > 0 ? `+${dollars(v)}` : dollars(v));

interface ProfileRow {
  key: StatKey;
  label: string;
  about: string;
  show: (v: number) => string;
  unit?: string;
  judged?: boolean;
}

function profileRows(ctx: SourcesContext): ProfileRow[] {
  const pieces = piecesOf(ctx.me);
  const rows: ProfileRow[] = [
    {
      key: "rate",
      label: "Savings rate",
      about: "Its target less what it spent, as a share of its target.",
      show: rate,
      judged: true,
    },
    ...pieces.map((p): ProfileRow => ({
      key: p,
      label: pieceLabel(p, ctx.kind),
      about: pieceAbout(p, ctx.kind),
      show: pts,
      unit: "points",
    })),
    {
      key: "targetPerExpected",
      label: "Target per expected dollar",
      about:
        "Its target over what ACOs nationally spend on patients with its risk scores and mix. Above $1.00, the target is high for how sick its patients are.",
      show: perDollar,
    },
    {
      key: "spendPerExpected",
      label: "Spending per expected dollar",
      about: "What it spent over the same expected cost.",
      show: perDollar,
    },
    {
      key: "hccPy",
      label: "Risk score",
      about:
        "CMS-HCC score, each enrollment type weighted by its patients this year. 1.00 is the national level.",
      show: score,
    },
    {
      key: "hccGrowth",
      label: "Risk score change since its base years",
      about: "This year's scores over its third base year's, holding this year's mix of types.",
      show: growth,
    },
  ];
  if (ctx.me.beyondDemog !== null)
    rows.push({
      key: "beyondDemog",
      label: "Risk change beyond age and enrollment",
      about:
        "Risk score growth less demographic score growth: roughly, the part from diagnoses rather than age or enrollment. CMS caps credit for this from 2024.",
      show: growth,
    });
  return rows;
}

function Profile({ ctx, basis }: { ctx: SourcesContext; basis: BasisKey }) {
  return (
    <ul className="divide-y rounded-card border">
      {profileRows(ctx).map((r) => {
        const stat: CareStat | undefined = ctx.stats[r.key][basis];
        const value = stat?.value ?? null;
        return (
          <li key={r.key} className="p-4">
            <div className="flex items-baseline justify-between gap-3">
              <Tip content={r.about}>
                <span className="font-semibold text-ink">{r.label}</span>
              </Tip>
              <span className="shrink-0 text-right tabular-nums">
                <span className="font-serif text-xl text-ink">
                  {value === null ? "–" : r.show(value)}
                </span>
                {r.unit && <span className="ml-1 text-footer text-subtle">{r.unit}</span>}
              </span>
            </div>
            {stat?.median != null ? (
              <div className="mt-2 grid gap-1 text-footer sm:grid-cols-[10rem_1fr] sm:items-center sm:gap-4">
                <span className="text-muted-foreground">Median {r.show(stat.median)}</span>
                {stat.percentile !== null && (
                  <PercentileStrip percentile={stat.percentile} judged={!!r.judged} />
                )}
              </div>
            ) : (
              <p className="mt-1 text-footer text-subtle">Too few others to compare.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Each piece as a bar from zero, with the group's median as a tick. */
function Pieces({ ctx, basis }: { ctx: SourcesContext; basis: BasisKey }) {
  const pieces = piecesOf(ctx.me);
  if (!pieces.length)
    return <p className="text-subtle">CMS didn&apos;t publish enough to split it.</p>;
  const rows = pieces.map((p) => ({
    key: p,
    value: pointsOf(ctx.me, p)!,
    typical: ctx.stats[p][basis]?.median ?? null,
  }));
  const max = Math.max(0.02, ...rows.flatMap((r) => [Math.abs(r.value), Math.abs(r.typical ?? 0)]));
  const at = (v: number) => 50 + (v / max) * 50;
  return (
    <div className="rounded-card border p-4 md:p-6">
      <ul className="space-y-5">
        {rows.map((r) => (
          <li key={r.key}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-ink">{pieceLabel(r.key, ctx.kind)}</span>
              <span className="shrink-0 tabular-nums">
                <span className="font-serif text-xl text-ink">{pts(r.value)}</span>
                <span className="ml-1 text-footer text-subtle">points</span>
              </span>
            </div>
            <span className="relative mt-2 block h-3" aria-hidden="true">
              <span className="absolute inset-y-0 left-1/2 w-px bg-slot-border" />
              <span
                className={`absolute inset-y-0 rounded-sm ${r.value >= 0 ? "bg-accent" : "bg-low"}`}
                style={{
                  left: `${Math.min(at(0), at(r.value))}%`,
                  width: `${Math.abs(at(r.value) - at(0))}%`,
                }}
              />
              {r.typical !== null && (
                <span
                  className="absolute -inset-y-1 w-0.5 bg-ink"
                  style={{ left: `${at(r.typical)}%` }}
                />
              )}
            </span>
            <p className="mt-1 text-footer text-muted-foreground">
              {r.typical !== null && <>Median {pts(r.typical)}. </>}
              {pieceAbout(r.key, ctx.kind)}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-5 flex items-baseline justify-between gap-3 border-t pt-3">
        <span className="font-semibold text-ink">Savings rate</span>
        <span className="font-serif text-xl text-ink tabular-nums">{rate(rateOf(ctx.me))}</span>
      </p>
      <p className="mt-2 text-footer text-subtle">
        Bars: this ACO, in points of its savings rate; they add up to it. Right of center adds to
        savings, left takes from them. Line: the median of the group above.
      </p>
    </div>
  );
}

function Ledger({ ctx }: { ctx: SourcesContext }) {
  const l = ledgerOf(ctx.me);
  if (!l) return null;
  const { me } = ctx;
  const rows: { label: string; value: number; sign?: string; strong?: boolean }[] = [
    {
      label: me.split
        ? "Its own history, grown at Medicare's trend"
        : "Its own history, grown at Medicare's trend, with its change in risk",
      value: l.ownPast,
    },
    ...(l.risk !== null ? [{ label: "Change in risk scores", value: l.risk, sign: "+" }] : []),
    { label: pieceLabel("adjustment", ctx.kind), value: l.adjustment, sign: "+" },
    { label: "Its spending target", value: l.target, sign: "=", strong: true },
    { label: "What it spent", value: -l.spending, sign: "−" },
    { label: "Savings", value: l.savings, sign: "=", strong: true },
  ];
  const notes = [
    me.split &&
      me.trend !== null &&
      `Medicare's trend from its base years: ${growth(me.trend - 1)}.`,
    me.split &&
      me.ratio !== null &&
      `Risk ratio CMS applied, as rebuilt: ${me.ratio.toFixed(3)}${me.capped ? ", held down by CMS's cap" : ""}.`,
    me.split &&
      !me.capped &&
      me.headroom !== null &&
      me.headroom > 0 &&
      `Its scores could have risen ${growth(me.headroom).slice(1)} more before the cap.`,
    !me.split &&
      "Risk change can't be told apart from its own past here: the published risk scores don't rebuild CMS's risk ratio for its group.",
  ].filter(Boolean);
  return (
    <div className="rounded-card border p-4 md:p-6">
      <table className="w-full text-left">
        <caption className="sr-only">How its target was built, per person a year</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={r.strong ? "border-t" : ""}>
              <td className="w-6 py-1.5 align-top text-subtle" aria-hidden="true">
                {r.sign ?? ""}
              </td>
              <th
                scope="row"
                className={`py-1.5 pr-3 align-top ${r.strong ? "font-semibold text-ink" : "font-normal"}`}
              >
                {r.label}
              </th>
              <td
                className={`py-1.5 text-right align-top tabular-nums whitespace-nowrap ${r.strong ? "font-serif text-xl text-ink" : ""}`}
              >
                {r.sign === "+" ? signedDollars(r.value) : dollars(Math.abs(r.value))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-footer text-muted-foreground">
        Per person a year, {ctx.year} dollars. {notes.join(" ")}
      </p>
    </div>
  );
}

function moneyRead(t: number | null, s: number | null): string {
  if (t === null) return "";
  const high = (x: number | null) => x !== null && x >= 75;
  const low = (x: number | null) => x !== null && x <= 25;
  if (high(t) && high(s))
    return "Its target is high for how sick its patients are, and so is its spending. The target carries an expensive past; it saves by spending below that past, not by spending little.";
  if (high(t))
    return "Its target is high for how sick its patients are, and its spending isn't. Both work for it.";
  if (low(t) && low(s))
    return "Its target is low for how sick its patients are. It saves only by spending even less.";
  if (low(t)) return "Its target is low for how sick its patients are, which makes saving hard.";
  if (low(s))
    return "Its target is about typical for how sick its patients are, and it spends less than most.";
  if (high(s))
    return "Its target is about typical for how sick its patients are, and it spends more than most.";
  return "Its target and its spending are both about typical for how sick its patients are.";
}

function Money({ ctx, basis }: { ctx: SourcesContext; basis: BasisKey }) {
  const t = ctx.stats.targetPerExpected[basis];
  const s = ctx.stats.spendPerExpected[basis];
  if (t?.value == null) return <p className="text-subtle">Risk scores weren&apos;t published.</p>;
  const tiles = [
    { label: "Target per expected dollar", stat: t },
    { label: "Spending per expected dollar", stat: s },
  ];
  return (
    <>
      <p className="max-w-3xl text-ink">{moneyRead(t.percentile, s?.percentile ?? null)}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {tiles.map(({ label, stat }) => (
          <div key={label} className="rounded-card border p-4">
            <p className="text-footer text-muted-foreground">{label}</p>
            <p className="mt-1 font-serif text-2xl text-ink tabular-nums">
              {stat?.value == null ? "–" : perDollar(stat.value)}
            </p>
            {stat?.median != null && (
              <p className="text-footer text-subtle">Median {perDollar(stat.median)}</p>
            )}
            {stat?.percentile != null && (
              <div className="mt-2 text-footer">
                <PercentileStrip percentile={stat.percentile} judged={false} />
              </div>
            )}
          </div>
        ))}
      </div>
      {ctx.me.expectedCost !== null && (
        <p className="mt-3 max-w-3xl text-footer text-muted-foreground">
          Expected cost: {dollars(ctx.me.expectedCost)} per person a year. That&apos;s what ACOs
          nationally spent in {ctx.year} per unit of risk score in each enrollment type, times its
          own scores and mix. National ACO costs, not its local market&apos;s, so a high-cost region
          reads high here.
        </p>
      )}
    </>
  );
}

function Risk({ ctx, basis }: { ctx: SourcesContext; basis: BasisKey }) {
  const { me } = ctx;
  if (me.hccPy === null) return <p className="text-subtle">Risk scores weren&apos;t published.</p>;
  const tile = (label: string, key: StatKey, show: (v: number) => string, note: string) => {
    const stat = ctx.stats[key][basis];
    if (stat?.value == null) return null;
    return (
      <div key={key} className="rounded-card border p-4">
        <p className="text-footer text-muted-foreground">{label}</p>
        <p className="mt-1 font-serif text-2xl text-ink tabular-nums">{show(stat.value)}</p>
        <p className="text-footer text-subtle">
          {note}
          {stat.median !== null && ` · median ${show(stat.median)}`}
        </p>
        {stat.percentile !== null && (
          <div className="mt-2 text-footer">
            <PercentileStrip percentile={stat.percentile} judged={false} />
          </div>
        )}
      </div>
    );
  };
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tile("Risk score", "hccPy", score, "1.00 is the national level")}
        {tile(
          "Change since its base years",
          "hccGrowth",
          growth,
          me.hccBy3 !== null ? `from ${score(me.hccBy3)}` : "",
        )}
        {tile(
          "Beyond age and enrollment",
          "beyondDemog",
          growth,
          me.demogGrowth !== null ? `demographic change ${growth(me.demogGrowth)}` : "",
        )}
      </div>
      {ctx.types.length > 0 && (
        <div
          tabIndex={0}
          role="region"
          aria-label="Risk score by enrollment type"
          className="mt-4 overflow-x-auto rounded-card border"
        >
          <table className="w-full min-w-[28rem] text-left text-footer">
            <caption className="sr-only">Risk score by enrollment type</caption>
            <thead className="text-subtle">
              <tr>
                <th scope="col" className="p-3 font-normal">
                  Enrollment type
                </th>
                <th scope="col" className="p-3 text-right font-normal">
                  Share of its patients
                </th>
                <th scope="col" className="p-3 text-right font-normal">
                  Base year 3
                </th>
                <th scope="col" className="p-3 text-right font-normal">
                  {ctx.year}
                </th>
                <th scope="col" className="p-3 text-right font-normal">
                  Change
                </th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-nums">
              {ctx.types.map((t) => (
                <tr key={t.key}>
                  <th scope="row" className="p-3 font-normal text-ink">
                    {t.label}
                  </th>
                  <td className="p-3 text-right">{rate(t.share)}</td>
                  <td className="p-3 text-right">{t.by3 === null ? "–" : score(t.by3)}</td>
                  <td className="p-3 text-right">{t.py === null ? "–" : score(t.py)}</td>
                  <td className="p-3 text-right">
                    {t.by3 && t.py !== null ? growth(t.py / t.by3 - 1) : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 max-w-3xl text-footer text-muted-foreground">
        CMS raises the target when scores rise from its base years, up to a cap:{" "}
        {me.rule === "demographic"
          ? "for agreements from 2024, demographic growth plus 3 points, applied only if its overall growth reaches it."
          : me.rule === "pathways"
            ? "3% per enrollment type for agreements that started from July 2019 through 2023."
            : "the cap depends on when its agreement started."}{" "}
        Scores are prospective: they use last year&apos;s diagnoses.
      </p>
    </>
  );
}

function Years({ ctx }: { ctx: SourcesContext }) {
  if (ctx.history.length < 2) return null;
  const cell = (v: number | undefined) => (v === undefined ? "–" : pts(v));
  const anyRest = ctx.history.some((h) => !h.split);
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Savings and their pieces by year"
      className="overflow-x-auto rounded-card border"
    >
      <table className="w-full min-w-[36rem] text-left text-footer">
        <caption className="sr-only">Its savings and their pieces, year by year</caption>
        <thead className="text-subtle">
          <tr>
            <th scope="col" className="p-3 font-normal">
              Year
            </th>
            <th scope="col" className="p-3 text-right font-normal">
              Saved
            </th>
            <th scope="col" className="p-3 text-right font-normal">
              Percentile
            </th>
            <th scope="col" className="p-3 text-right font-normal">
              Own past
            </th>
            <th scope="col" className="p-3 text-right font-normal">
              Adjustment
            </th>
            <th scope="col" className="p-3 text-right font-normal">
              Risk
            </th>
            <th scope="col" className="p-3 text-right font-normal">
              Target per expected $
            </th>
            <th scope="col" className="p-3 text-right font-normal">
              Risk score
            </th>
          </tr>
        </thead>
        <tbody className="divide-y tabular-nums">
          {[...ctx.history].reverse().map((h) => (
            <tr key={h.year} className={h.year === ctx.year ? "bg-accent-soft" : ""}>
              <th scope="row" className="p-3 font-semibold text-ink">
                {h.year}
                {h.renewed && (
                  <span className="block text-footer font-normal text-subtle">new agreement</span>
                )}
              </th>
              <td className="p-3 text-right text-ink">{rate(h.rate)}</td>
              <td className="p-3 text-right">
                {h.ratePercentile === null ? "–" : Math.floor(h.ratePercentile)}
              </td>
              <td className="p-3 text-right">
                {h.split ? cell(h.points.own) : `${cell(h.points.rest)}*`}
              </td>
              <td className="p-3 text-right">{cell(h.points.adjustment)}</td>
              <td className="p-3 text-right">{h.split ? cell(h.points.risk) : "*"}</td>
              <td className="p-3 text-right">
                {h.targetPerExpected === null ? "–" : perDollar(h.targetPerExpected)}
              </td>
              <td className="p-3 text-right">{h.hccPy === null ? "–" : score(h.hccPy)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t p-3 text-footer text-subtle">
        Pieces in points of the savings rate. Percentile: share of that year&apos;s ACOs with a
        lower savings rate.
        {anyRest && " *Own past and risk change together, where they can't be told apart."}
      </p>
    </div>
  );
}

const SHARE_LABEL: Record<string, string> = {
  share_own: "spending against their own past",
  share_adjustment: "adjustments",
  share_risk: "risk score change",
};

function Program({ ctx, insightsHref }: { ctx: SourcesContext; insightsHref: string }) {
  const p = ctx.program;
  if (!p) return null;
  const shares = Object.entries(p.pieces.shares)
    .filter(([, s]) => s.share !== null)
    .sort((a, b) => b[1].share! - a[1].share!)
    .map(
      ([k, s]) =>
        `${SHARE_LABEL[k] ?? k} ${Math.round(s.share! * 100)
          .toString()
          .replace("-", "−")}%${s.share! < 0 ? " (it works against the others)" : ""}`,
    );
  const rho = p.use.target_per_expected?.rho;
  const top = ctx.yoy?.stay_on_top;
  return (
    <div className="rounded-card bg-slot p-4 text-footer md:p-6">
      <p className="text-ink">
        <span className="font-semibold">Across the program in {ctx.year}:</span> how much of the
        difference in savings rates between the {p.pieces.n} ACOs that could be split comes from
        each piece: {shares.join(", ")}.
        {rho != null &&
          ` A high target for how sick patients are ${Math.abs(rho) < 0.1 ? "barely moves with" : rho > 0 ? "goes with" : "goes against"} a high savings rate (correlation ${twoPlaces(rho)}).`}
        {top &&
          ` Of the top quarter of savers in ${ctx.year - 1}, ${Math.round(top.share * 100)}% were still in it in ${ctx.year}; chance alone would keep 25%.`}
      </p>
      <Link href={insightsHref} className="mt-2 inline-block font-semibold text-accent">
        Where savings come from, across every ACO →
      </Link>
    </div>
  );
}

const SECTIONS = [
  { id: "profile", label: "Against others" },
  { id: "pieces", label: "Where savings come from" },
  { id: "target", label: "How its target was built" },
  { id: "money", label: "Money for its patients" },
  { id: "risk", label: "Its risk" },
  { id: "years", label: "Year by year" },
];

/** The Benchmark and risk tab: how this ACO's savings were made, in CMS's own benchmark terms. */
export function Sources({
  ctx,
  source,
  insightsHref,
}: {
  ctx: SourcesContext;
  source: string;
  insightsHref: string;
}) {
  const [basis, setBasis] = useState<BasisKey>("all");
  const group = ctx.bases.find((b) => b.key === basis)?.group ?? "ACOs";
  const has = (key: PieceKey) => piecesOf(ctx.me).includes(key);
  return (
    <>
      <p className="max-w-3xl text-lead">{ctx.headlines[basis]}</p>

      <BasisPicker
        bases={ctx.bases}
        basis={basis}
        onChange={setBasis}
        note="Percentiles say how many are below it. Only the savings rate is scored: a high target or a high risk score is neither good nor bad on its own."
      />

      <nav aria-label="On this tab" className="mt-5 flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="rounded-full border px-3 py-1 text-footer text-ink hover:border-accent"
          >
            {s.label}
          </a>
        ))}
      </nav>

      <section id="profile" className="mt-12 scroll-mt-32">
        <h2 className="font-serif text-heading text-ink">Against {group}</h2>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          Its savings, the pieces they came from, how much money its target gives for how sick its
          patients are, and its risk, each placed among {group}.
        </p>
        <div className="mt-4">
          <Profile ctx={ctx} basis={basis} />
        </div>
      </section>

      <section id="pieces" className="mt-12 scroll-mt-32">
        <h2 className="font-serif text-heading text-ink">Where its savings come from</h2>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          CMS builds each target from the ACO&apos;s own past spending, grown at Medicare&apos;s
          trend, then adds an adjustment
          {has("risk") ? " and credit for a change in its patients' risk scores" : ""}. Savings are
          the target less what it spent, so they split into those pieces exactly.
        </p>
        <div className="mt-4">
          <Pieces ctx={ctx} basis={basis} />
        </div>
      </section>

      <section id="target" className="mt-12 scroll-mt-32">
        <h2 className="font-serif text-heading text-ink">How its target was built</h2>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          The same pieces in dollars, in the order CMS adds them.
        </p>
        <div className="mt-4">
          <Ledger ctx={ctx} />
        </div>
      </section>

      <section id="money" className="mt-12 scroll-mt-32">
        <h2 className="font-serif text-heading text-ink">Money for its patients</h2>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          Its target and its spending, each over what its patients would be expected to cost for
          their risk scores. This is how to tell a generous target from a thrifty ACO.
        </p>
        <div className="mt-4">
          <Money ctx={ctx} basis={basis} />
        </div>
      </section>

      <section id="risk" className="mt-12 scroll-mt-32">
        <h2 className="font-serif text-heading text-ink">Its patients&apos; risk</h2>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          How sick its patients are by CMS&apos;s scores, and how much that changed since its base
          years.
        </p>
        <div className="mt-4">
          <Risk ctx={ctx} basis={basis} />
        </div>
      </section>

      {ctx.history.length > 1 && (
        <section id="years" className="mt-12 scroll-mt-32">
          <h2 className="font-serif text-heading text-ink">Year by year</h2>
          <p className="mt-1 max-w-3xl text-muted-foreground">
            Whether the same piece carries it every year. {ctx.historyRead}
          </p>
          <div className="mt-4">
            <Years ctx={ctx} />
          </div>
        </section>
      )}

      <div className="mt-12">
        <Program ctx={ctx} insightsHref={insightsHref} />
      </div>

      <p className="mt-10 max-w-3xl text-footer text-subtle">
        Source: CMS {source}, PY{ctx.year}: ABtotBnchmk, ABtotExp, UpdatedBnchmk, HistBnchmk,
        RegAdj, PriorSavAdj, FinalAdjCat (2022–23: PosRegAdj), CMS_HCC_RiskScore_*,
        Demog_RiskScore_*, RR_weight_*, Per_Capita_Exp_ALL_*, N_AB_Year_*_PY. Pieces are accounting
        inside CMS&apos;s formula, not causes: better care, healthier patients and the luck of its
        base years all land in &ldquo;own past&rdquo;. The risk ratio is rebuilt from published
        scores, which are taken as already renormalized. PY2025 ACOs with 2024 or 2025 agreement
        starts get two pieces because the rebuilt ratio failed its check for those groups. Method
        and checks: docs/methods/aco-savings-sources.md.
      </p>
    </>
  );
}
