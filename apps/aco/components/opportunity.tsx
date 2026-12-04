"use client";

import { useMemo, useState } from "react";
import {
  applyRiskCap,
  DEFAULT_OFFSET,
  percentileRank,
  runScenario,
  shareWithChange,
  type GrossModel,
  type Levers,
  type PaymentResult,
  type QualityStandard,
  type ScenarioBaseline,
} from "@dwl/mssp-rules";
import { Button } from "@dwl/ui/components/button";
import { Input } from "@dwl/ui/components/input";
import { compactDollars, count, dollars, percent, signed } from "@/lib/format";
import {
  atPercentile,
  ordinal,
  presetRate,
  show,
  type MetricKey,
  type Standing,
} from "@/lib/performance";
import { caughtUp, type Closing } from "@/lib/closing";
import { Costs } from "./costs";

export interface OpportunityProps {
  standings: Record<MetricKey, Standing | null>;
  peerCount: number;
  baseline: ScenarioBaseline;
  published: number;
  matches: boolean;
  ended: boolean;
  /** What the ACO list shows: the smaller of two bases at the top quarter. Null if no fair match. */
  listed: number | null;
  ed: { estimate: number; se: number };
  observed: GrossModel[];
  yearly: Record<string, { n: number; quantiles: number[] }>;
  /** How often ACOs this far behind caught up. Counts only. */
  closing: Closing;
}

type LeverKey = "admissions" | "snfStays" | "snfLengthOfStay" | "edVisits";
/** `ways` is how ACOs commonly work on each one. Not a claim about what any of them achieves. */
const LEVERS: { key: LeverKey; metric: MetricKey; ways: string }[] = [
  {
    key: "admissions",
    metric: "admissions",
    ways: "Calls and visits in the days after discharge, closer management of chronic conditions, and catching problems early at home.",
  },
  {
    key: "snfStays",
    metric: "snf_discharges",
    ways: "Sending people home with home health when that's safe, instead of to a nursing facility.",
  },
  {
    key: "snfLengthOfStay",
    metric: "snf_length_of_stay",
    ways: "Working with fewer nursing facilities that agree to discharge goals, with clinicians who see patients there.",
  },
  {
    key: "edVisits",
    metric: "ed_not_admitted",
    ways: "Same-day and after-hours appointments and a nurse line, so minor problems don't end up in the ER.",
  },
];
type Preset = "year" | 50 | 75 | 90;
const PRESETS: { at: Preset; label: string; note: string }[] = [
  {
    at: "year",
    label: "One strong year",
    note: "As much as the best tenth of ACOs improve in a year",
  },
  { at: 50, label: "The typical peer", note: "Its peers' median" },
  { at: 75, label: "Top quarter", note: "Better than 3 in 4 peers" },
  { at: 90, label: "Best tenth", note: "Better than 9 in 10 peers" },
];
/** Index into the 0–100 quantiles of yearly change. Every lever here is better lower. */
const STRONG_YEAR = 10;

const RULES: Record<PaymentResult["rule"], string> = {
  sharing_rate: "its share of savings",
  payment_limit: "the cap on payments",
  loss_rate: "its share of the overspend",
  loss_limit: "the cap on losses",
  below_minimum_savings_rate: "the bar it has to clear",
  within_minimum_loss_rate: "the margin before losses count",
  quality_not_met: "the quality bar",
  guardrail_no_savings: "a CMS guardrail",
  one_sided_no_losses: "a contract with no losses owed",
  no_gap: "nothing, with no gap",
};
const STANDARDS: [QualityStandard, string][] = [
  ["met", "Standard met"],
  ["alternative", "Only the alternative met"],
  ["not_met", "Neither met"],
];

type Targets = Partial<Record<LeverKey, number>>;

/** "About 1 in 12 ACO-years moved this far." */
function track(change: number, yearly: { n: number; quantiles: number[] } | undefined) {
  if (!yearly || change === 0) return null;
  const share = shareWithChange(yearly.quantiles, change);
  const years = yearly.n.toLocaleString("en-US");
  if (share === 0) return { text: `None of ${years} ACO-years moved this far`, hard: true };
  const pct = share * 100;
  return {
    text: `${pct < 1 ? "Under 1" : Math.round(pct)}% of ${years} ACO-years moved this far in a year`,
    hard: pct < 5,
  };
}

export function Opportunity(props: OpportunityProps) {
  const { standings, peerCount, baseline, published, matches, ended, listed } = props;
  const { ed, observed, yearly, closing } = props;
  const initial = baseline.payment.quality;
  const [preset, setPreset] = useState<Preset>(75);
  const [custom, setCustom] = useState<Targets>({});
  const [quality, setQuality] = useState(initial);
  const [risk, setRisk] = useState(0);
  const [offset, setOffset] = useState(DEFAULT_OFFSET.base * 100);

  const rows = LEVERS.map(({ key, metric }) => {
    const s = standings[metric];
    if (!s || s.value === 0) return { key, metric, s: null, target: 0, rate: 0, change: 0 };
    const own = custom[key];
    const rate =
      own !== undefined
        ? atPercentile(s, own)
        : preset === "year"
          ? s.value * (1 + (yearly[metric]?.quantiles[STRONG_YEAR] ?? 0))
          : presetRate(s, preset);
    const change = Math.max(-1, Math.min(1, rate / s.value - 1));
    const target =
      own ??
      (preset !== "year" && preset > s.percentile ? preset : null) ??
      percentileRank(
        rate,
        s.peers.map((p) => p.value),
        "lower",
      );
    return { key, metric, s, target, rate, change };
  });

  const qualityChanged = quality.standard !== initial.standard || quality.score !== initial.score;
  const use = Object.fromEntries(rows.map((r) => [r.key, r.change])) as Record<LeverKey, number>;
  const useKey = JSON.stringify(use);

  const { result, alone } = useMemo(() => {
    const levers = JSON.parse(useKey) as Record<LeverKey, number>;
    const base = offset / 100;
    const options = {
      ed,
      observed,
      offset: {
        base,
        low: Math.min(DEFAULT_OFFSET.low, base),
        high: Math.max(DEFAULT_OFFSET.high, base),
      },
    };
    const full: Levers = {
      ...levers,
      riskScore: risk,
      quality: qualityChanged ? quality : undefined,
    };
    return {
      result: runScenario(baseline, full, options),
      alone: Object.fromEntries(
        LEVERS.map(({ key }) => [
          key,
          -runScenario(baseline, { [key]: levers[key] }, { ...options, draws: 1 }).spendChange,
        ]),
      ) as Record<LeverKey, number>,
    };
  }, [baseline, useKey, risk, quality, qualityChanged, offset, ed, observed]);

  if (ended || peerCount === 0 || rows.every((r) => r.s === null)) {
    return (
      <section className="mt-10">
        <h2 className="font-serif text-heading text-ink">The levers</h2>
        <p className="mt-4 rounded-card border p-4">
          {ended
            ? "This ACO left the program mid-year, so scenarios aren't available."
            : "There are too few peers to set targets from. Turn off a peer filter."}
        </p>
      </section>
    );
  }

  const benchmark = baseline.payment.benchmark;
  const before = (benchmark - baseline.payment.expenditure) / benchmark;
  const after =
    (result.scenarioBenchmark - baseline.payment.expenditure - result.spendChange) /
    result.scenarioBenchmark;
  const msr = baseline.payment.minimumSavingsRate;
  const largest = Math.max(1, ...rows.map((r) => Math.abs(alone[r.key])));
  const ordered = [...rows].sort((a, b) => alone[b.key] - alone[a.key]);
  const top = ordered[0]!;
  const cap = baseline.risk && applyRiskCap(baseline.risk);
  const label = PRESETS.find((p) => p.at === preset);
  const pick = (at: Preset) => {
    setPreset(at);
    setCustom({});
  };

  // Gauge runs from the lowest to the highest of its four numbers, with room either side.
  const ends = [before, after, msr, 0];
  const low = Math.min(...ends) - 0.01;
  const high = Math.max(...ends) + 0.01;
  const at = (v: number) => `${((v - low) / (high - low)) * 100}%`;

  return (
    <>
      <section className="mt-10">
        <h2 className="font-serif text-heading text-ink">The levers</h2>
        <p className="mt-2 max-w-3xl">
          Four kinds of care use drive most of what an ACO can save. Pick a target its peers already
          hit, or the kind of gain ACOs really make in a good year, or drag each slider yourself.
          The program&apos;s payment rules then work out how much more the ACO would keep.
        </p>

        <div
          role="group"
          aria-label="Target"
          className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {PRESETS.map((p) => (
            <button
              key={p.at}
              type="button"
              aria-pressed={preset === p.at && Object.keys(custom).length === 0}
              onClick={() => pick(p.at)}
              className="rounded-card border p-4 text-left transition-colors hover:bg-slot focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-accent aria-pressed:bg-accent-soft"
            >
              <span className="block font-serif text-2xl text-ink">{p.label}</span>
              <span className="text-footer text-muted-foreground">
                {p.note}
                {p.at === "year" ? "" : ` of ${peerCount} peers`}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-8 rounded-card border p-6 md:p-8 lg:grid-cols-[1fr_21rem] lg:gap-12">
          <div className="space-y-6">
            {ordered.map((r) => {
              if (!r.s) return null;
              const reach = track(r.change, yearly[r.metric]);
              const caught =
                preset === 75 && custom[r.key] === undefined
                  ? caughtUp(-r.change, closing.levers[r.metric], closing.bands)
                  : null;
              const worth = alone[r.key];
              return (
                <div key={r.key} className="border-b pb-6 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <h3 className="font-semibold text-ink">{r.s.metric.label}</h3>
                    <span className="font-serif text-2xl text-ink tabular-nums">
                      {r.change === 0 ? "No change" : signed(compactDollars(worth), worth)}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slot" aria-hidden="true">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${worth < 0 ? "bg-low" : "bg-accent"}`}
                      style={{ width: `${(Math.abs(worth) / largest) * 100}%` }}
                    />
                  </div>
                  <p className="mt-3 text-sm tabular-nums">
                    {show(r.s.metric, r.s.value)} now ({ordinal(r.s.percentile)} percentile) →{" "}
                    <strong className="text-ink">{show(r.s.metric, r.rate)}</strong> (
                    {ordinal(r.target)} percentile)
                    {r.change !== 0 && <>, {signed(percent(r.change), r.change)}</>}
                    {r.change === 0 && preset !== "year" && preset <= r.s.percentile && (
                      <>. Already at or past the {ordinal(preset)} percentile</>
                    )}
                  </p>
                  <input
                    type="range"
                    min={1}
                    max={99}
                    value={Math.round(r.target)}
                    aria-label={`${r.s.metric.label} target percentile`}
                    aria-valuetext={`${ordinal(r.target)} percentile, ${show(r.s.metric, r.rate)} ${r.s.metric.unit}`}
                    onChange={(e) => setCustom((c) => ({ ...c, [r.key]: Number(e.target.value) }))}
                    className="mt-1 w-full accent-accent"
                  />
                  {reach && (
                    <p
                      className={`text-footer ${reach.hard ? "font-medium text-low" : "text-subtle"}`}
                    >
                      {reach.text}
                      {reach.hard ? ". More than a year's work." : "."}
                    </p>
                  )}
                  {caught && <p className="text-footer text-subtle">{caught}</p>}
                  <p className="mt-2 text-footer text-muted-foreground">
                    <span className="font-semibold text-ink">Common ways in: </span>
                    {LEVERS.find((l) => l.key === r.key)!.ways}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="lg:border-l lg:pl-8">
            <div aria-live="polite">
              <p className="text-link font-semibold text-accent">
                What the ACO would keep{" "}
                {Object.keys(custom).length
                  ? "at your targets"
                  : label
                    ? `at ${label.label.toLowerCase()}`
                    : ""}
              </p>
              <p className="mt-3 font-serif text-display text-ink tabular-nums">
                {compactDollars(result.net)}
              </p>
              <p className="mt-2">
                {signed(compactDollars(result.change), result.change)} from{" "}
                {compactDollars(result.baseline.netSavings)} today
                {result.low !== result.high && (
                  <span className="block text-sm">
                    Range {compactDollars(result.low)} to {compactDollars(result.high)}
                  </span>
                )}
              </p>
            </div>

            {preset === 75 && Object.keys(custom).length === 0 && (
              <p className="mt-3 text-footer text-subtle">
                {listed === null
                  ? "The ACO list shows no upside for this ACO, because no ACO serves people similar enough to compare fairly."
                  : Math.abs(listed - result.change) < 1
                    ? "The ACO list shows the same figure."
                    : `The ACO list shows ${signed(compactDollars(listed), listed)}. It uses whichever is smaller: this against similar contracts, or against similar patients.`}
              </p>
            )}

            <div className="mt-8">
              <p className="text-sm font-semibold text-ink">Savings rate, before the rules</p>
              <div className="relative mt-9 mb-9 h-2 rounded-full bg-slot">
                <span
                  className="absolute inset-y-0 rounded-full bg-accent/30 transition-all duration-500 motion-reduce:transition-none"
                  style={{
                    left: at(Math.min(before, after)),
                    width: `${(Math.abs(after - before) / (high - low)) * 100}%`,
                  }}
                />
                <span className="absolute -inset-y-2 w-px bg-ink" style={{ left: at(msr) }} />
                <span
                  className="absolute top-5 -translate-x-1/2 text-footer whitespace-nowrap text-muted-foreground"
                  style={{ left: `clamp(3.5rem, ${at(msr)}, calc(100% - 3.5rem))` }}
                >
                  Bar {percent(msr)}
                </span>
                <span
                  className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink"
                  style={{ left: at(before) }}
                />
                <span
                  className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-accent transition-[left] duration-500 motion-reduce:transition-none"
                  style={{ left: at(after) }}
                />
              </div>
              <p className="text-sm tabular-nums">
                {percent(before)} now → <strong className="text-ink">{percent(after)}</strong>.{" "}
                {after >= msr
                  ? "Clears the bar to share savings."
                  : `${compactDollars((msr - after) * result.scenarioBenchmark)} short of the bar to share savings.`}{" "}
                What it&apos;s paid comes down to {RULES[result.scenario.rule]}.
              </p>
            </div>

            <dl className="mt-6 space-y-1 border-t pt-4 text-sm tabular-nums">
              {[
                ["Change in spending", result.spendChange],
                ["Change in target", result.benchmarkChange],
                ["Medicare keeps", result.scenario.medicareNet],
              ].map(([name, v]) => (
                <div key={name} className="flex justify-between">
                  <dt>{name}</dt>
                  <dd className="text-ink">
                    {name === "Medicare keeps"
                      ? compactDollars(v as number)
                      : signed(compactDollars(v as number), v as number)}
                  </dd>
                </div>
              ))}
            </dl>

            {result.observed && (
              <div className="mt-5 rounded-md bg-slot p-4 text-footer text-muted-foreground">
                <p className="font-semibold text-ink">
                  If the target falls too: {compactDollars(result.observed.net)}
                </p>
                <p className="mt-1">
                  When ACOs cut admissions, their targets tend to fall too, which the main figure
                  ignores. Allowing for that, the range is {compactDollars(result.observed.low)} to{" "}
                  {compactDollars(result.observed.high)}. It&apos;s a pattern across ACOs, and it
                  can&apos;t price nursing-facility length of stay.
                </p>
              </div>
            )}
            {top && alone[top.key] > 0 && top.s && (
              <p className="mt-5 text-sm">
                Largest single lever: <strong className="text-ink">{top.s.metric.label}</strong>,{" "}
                {compactDollars(alone[top.key])} of gross savings on its own.
              </p>
            )}
            {result.scenario.lossLimitBasis === "benchmark_only" && (
              <p className="mt-3 text-footer text-muted-foreground">
                The real loss could be smaller. There&apos;s a cap tied to the ACO&apos;s own
                revenue, and CMS doesn&apos;t publish that revenue.
              </p>
            )}
            {baseline.payment.guardrail && (
              <p className="mt-3 text-footer text-muted-foreground">
                A CMS guardrail applied this year. It stays on here, so no extra savings get shared.
              </p>
            )}
            {!matches && (
              <p className="mt-3 text-footer text-muted-foreground">
                This starts from my copy of the payment rules. CMS&apos;s own figure is{" "}
                {dollars(published)}.
              </p>
            )}
          </div>
        </div>

        <details className="mt-4 rounded-card border p-6">
          <summary className="cursor-pointer font-semibold text-accent">
            More levers: quality, risk coding and assumptions
          </summary>
          <div className="mt-6 grid gap-10 md:grid-cols-2">
            <fieldset>
              <legend className="font-serif text-xl text-ink">Quality</legend>
              <p className="pt-2 text-footer text-subtle">
                Quality works like a gate. Once an ACO is over the bar, a higher score doesn&apos;t
                raise its share. Meeting the bar depends on more than the total score, so pick the
                outcome here.
              </p>
              <div className="mt-3 flex flex-wrap gap-4">
                <label className="text-footer font-medium text-ink">
                  Outcome
                  <select
                    value={quality.standard}
                    onChange={(e) =>
                      setQuality((q) => ({ ...q, standard: e.target.value as QualityStandard }))
                    }
                    className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm text-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {STANDARDS.filter(
                      ([s]) => s !== "alternative" || baseline.payment.performanceYear >= 2023,
                    ).map(([value, name]) => (
                      <option key={value} value={value}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="w-28 text-footer font-medium text-ink">
                  Score, 0–100
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={0.1}
                    value={quality.score}
                    onChange={(e) =>
                      setQuality((q) => ({
                        ...q,
                        score: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                      }))
                    }
                    className="mt-1"
                  />
                </label>
              </div>
            </fieldset>

            <fieldset>
              <legend className="font-serif text-xl text-ink">Risk coding</legend>
              <p className="pt-2 pb-3 text-footer text-subtle">
                This is about recording diagnoses accurately and completely, so peers&apos; coding
                isn&apos;t a target. Better coding raises the spending target, not spending, and it
                counts toward next year&apos;s score.{" "}
                {cap
                  ? `The cap is weighted demographic growth (${signed(percent(cap.cap - 1.03), cap.cap - 1.03)}) plus 3 points, or ${signed(percent(cap.cap - 1), cap.cap - 1)}. Risk growth counted toward the benchmark is ${signed(percent(cap.aggregate - 1), cap.aggregate - 1)}.${cap.capped ? " This ACO is at the cap, so more coding adds little or nothing." : ""}`
                  : "Not available: CMS's cap needs inputs that aren't published for this ACO."}
              </p>
              <label className="block">
                <span className="flex justify-between gap-4 text-sm font-medium text-ink">
                  Documented risk scores
                  <output className="tabular-nums">{signed(percent(risk), risk)}</output>
                </span>
                <input
                  type="range"
                  min={-5}
                  max={5}
                  step={0.1}
                  disabled={!cap}
                  value={Math.round(risk * 1000) / 10}
                  onChange={(e) => setRisk(Number(e.target.value) / 100)}
                  className="mt-2 w-full accent-accent disabled:opacity-50"
                />
              </label>
              {result.riskCapped && (
                <p className="text-footer text-muted-foreground">
                  The cap applies in this scenario.
                </p>
              )}
            </fieldset>

            <label className="block">
              <span className="flex justify-between gap-4 text-sm font-medium text-ink">
                Avoided care that returns as other care
                <output className="tabular-nums">{offset}%</output>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={offset}
                onChange={(e) => setOffset(Number(e.target.value))}
                className="mt-2 w-full accent-accent"
              />
              <span className="block text-footer text-subtle">
                An assumption. The range varies it from 10% to 50%. Public county data couldn&apos;t
                settle it. Studies of nursing-facility stays read so far run from nothing coming
                back to about half, and none puts dollars on what replaces a hospital stay. Rules
                and method: docs/methods/aco-returning-care.md.
              </span>
            </label>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="mt-6"
            onClick={() => {
              pick(75);
              setQuality(initial);
              setRisk(0);
              setOffset(DEFAULT_OFFSET.base * 100);
            }}
          >
            Reset
          </Button>
        </details>
        <p className="mt-3 max-w-3xl text-footer text-subtle">
          Calculated under the program&apos;s rules for {count(baseline.personYears)} person-years,
          not a forecast. Each lever&apos;s bar is gross savings on its own; together they can
          differ, because fewer admissions also mean fewer nursing-facility stays. The range covers
          the returning-care assumption and the ED estimate only. How far ACOs move in a year is
          measured against the national median change, PY2022–25.
        </p>
      </section>
      <Costs
        gain={result.change}
        low={result.low - result.baseline.netSavings}
        high={result.high - result.baseline.netSavings}
        people={baseline.personYears}
      />
    </>
  );
}
