"use client";

import { useMemo, useState } from "react";
import {
  applyRiskCap,
  DEFAULT_OFFSET,
  runScenario,
  type Levers,
  type PaymentResult,
  type QualityStandard,
  type ScenarioBaseline,
} from "@dwl/mssp-rules";
import { Button } from "@dwl/ui/components/button";
import { Input } from "@dwl/ui/components/input";
import { compactDollars, dollars, percent, signed } from "@/lib/format";

interface Coefficient {
  estimate: number;
  se: number;
  low: number;
  high: number;
}

interface Props {
  baseline: ScenarioBaseline;
  published: number;
  matches: boolean;
  ed: Coefficient;
  observed: { admissions: Coefficient; snf_discharges: Coefficient };
}

const RULES: Record<PaymentResult["rule"], string> = {
  sharing_rate: "the sharing rate",
  payment_limit: "the payment limit",
  loss_rate: "the shared loss rate",
  loss_limit: "the loss limit",
  below_minimum_savings_rate: "the minimum savings rate",
  within_minimum_loss_rate: "the minimum loss rate",
  quality_not_met: "the quality standard",
  guardrail_no_savings: "the guardrail",
  one_sided_no_losses: "one-sided risk",
  no_gap: "no gap",
};
const STEP = {
  utilization: "Utilization",
  quality: "Quality",
  risk: "Risk coding",
  program_cost: "Program cost",
};
const STANDARDS: [QualityStandard, string][] = [
  ["met", "Standard met"],
  ["alternative", "Only the alternative met"],
  ["not_met", "Neither met"],
];

const ZERO = { admissions: 0, snfStays: 0, snfLengthOfStay: 0, edVisits: 0, riskScore: 0 };

function Slider(props: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const text = signed(percent(props.value, props.step < 1 ? 1 : 0), props.value);
  return (
    <label className="block">
      <span className="flex justify-between gap-4 text-sm font-medium text-ink">
        {props.label}
        <output className="tabular-nums">{text}</output>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={Math.round(props.value * 1000) / 10}
        disabled={props.disabled}
        aria-valuetext={text}
        onChange={(e) => props.onChange(Number(e.target.value) / 100)}
        className="mt-2 w-full accent-accent disabled:opacity-50"
      />
      <span className="block text-footer text-subtle">{props.hint}</span>
    </label>
  );
}

export function ScenarioPanel({ baseline, published, matches, ed, observed }: Props) {
  const initial = baseline.payment.quality;
  const [levers, setLevers] = useState(ZERO);
  const [quality, setQuality] = useState(initial);
  const [offset, setOffset] = useState(DEFAULT_OFFSET.base * 100);
  const [cost, setCost] = useState("");
  const set = (key: keyof typeof ZERO) => (v: number) => setLevers((l) => ({ ...l, [key]: v }));

  const programCost = Math.max(0, Number(cost) || 0);
  const qualityChanged = quality.standard !== initial.standard || quality.score !== initial.score;

  const result = useMemo(() => {
    const input: Levers = {
      ...levers,
      quality: qualityChanged ? quality : undefined,
      programCost,
    };
    const base = offset / 100;
    return runScenario(baseline, input, {
      ed,
      offset: {
        base,
        low: Math.min(DEFAULT_OFFSET.low, base),
        high: Math.max(DEFAULT_OFFSET.high, base),
      },
    });
  }, [baseline, levers, quality, qualityChanged, programCost, offset, ed]);

  const cap = baseline.risk && applyRiskCap(baseline.risk);
  const perYear = (rate: number, change: number) => rate * change * baseline.personYears;
  const admissionsChange = levers.admissions * baseline.admissions;
  const snfChange = levers.snfStays * baseline.snfStays;
  const observedChange =
    perYear(observed.admissions.estimate, admissionsChange) +
    perYear(observed.snf_discharges.estimate, snfChange);
  const changed = qualityChanged || programCost > 0 || Object.values(levers).some((v) => v !== 0);

  return (
    <div className="grid gap-10 rounded-card border p-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-8">
        <fieldset className="space-y-5">
          <legend className="font-serif text-xl text-ink">Utilization</legend>
          <div className="grid gap-6 pt-3 sm:grid-cols-2">
            <Slider
              label="Admissions"
              hint={`Now ${baseline.admissions.toFixed(0)} per 1,000`}
              min={-30}
              max={30}
              step={1}
              value={levers.admissions}
              onChange={set("admissions")}
            />
            <Slider
              label="SNF stays"
              hint={`Now ${baseline.snfStays.toFixed(0)} per 1,000`}
              min={-30}
              max={30}
              step={1}
              value={levers.snfStays}
              onChange={set("snfStays")}
            />
            <Slider
              label="SNF length of stay"
              hint="Assumes SNF spend scales with days"
              min={-30}
              max={30}
              step={1}
              value={levers.snfLengthOfStay}
              onChange={set("snfLengthOfStay")}
            />
            <Slider
              label="ED visits, not admitted"
              hint={`Now ${baseline.edNotAdmitted.toFixed(0)} per 1,000. Dollars from the statistics`}
              min={-30}
              max={30}
              step={1}
              value={levers.edVisits}
              onChange={set("edVisits")}
            />
          </div>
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
              An assumption with no published source. The range varies it from 10% to 50%.
            </span>
          </label>
        </fieldset>

        <fieldset>
          <legend className="font-serif text-xl text-ink">Quality</legend>
          <p className="pt-2 text-footer text-subtle">
            A threshold. Above the standard, a higher score doesn&apos;t raise shared savings.
            Whether the standard is met depends on more than the total score, so choose it here.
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
                ).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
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
            Accurate, complete documentation only. It raises the benchmark, not spend, and diagnoses
            count toward the next year&apos;s score.{" "}
            {cap
              ? `Risk growth since the benchmark year is ${signed(percent(cap.aggregate - 1), cap.aggregate - 1)} after the cap; the cap is ${signed(percent(cap.cap - 1), cap.cap - 1)}.${cap.capped ? " This ACO is at the cap." : ""} Treats published scores as renormalized.`
              : "Not available: CMS's cap needs inputs that aren't published for this ACO."}
          </p>
          <Slider
            label="Documented risk scores"
            hint="Same change for every enrollment type"
            min={-5}
            max={5}
            step={0.1}
            disabled={!cap}
            value={levers.riskScore}
            onChange={set("riskScore")}
          />
        </fieldset>

        <label className="block w-56 text-footer font-medium text-ink">
          Program cost, dollars a year (optional)
          <Input
            type="number"
            min={0}
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            className="mt-1"
          />
        </label>
      </div>

      <div className="lg:border-l lg:pl-8">
        <div aria-live="polite">
          <p className="text-footer text-muted-foreground">Net savings</p>
          <p className="font-serif text-stat text-ink">{compactDollars(result.net)}</p>
          <p className="mt-2 text-sm">
            {changed ? (
              <>
                {signed(compactDollars(result.change), result.change)} from{" "}
                {compactDollars(result.baseline.netSavings)}
                {result.low !== result.high && (
                  <>
                    <br />
                    Range {compactDollars(result.low)} to {compactDollars(result.high)}
                  </>
                )}
              </>
            ) : (
              "Move a lever to start."
            )}
          </p>
          <p className="mt-3 text-sm">Decided by {RULES[result.scenario.rule]}.</p>
        </div>

        {result.steps.length > 0 && (
          <dl className="mt-6 space-y-1 border-t pt-4 text-sm tabular-nums">
            {result.steps.map((s) => (
              <div key={s.lever} className="flex justify-between">
                <dt>{STEP[s.lever]}</dt>
                <dd className="font-medium text-ink">
                  {signed(compactDollars(s.change), s.change)}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <dl className="mt-4 space-y-1 border-t pt-4 text-sm tabular-nums">
          <div className="flex justify-between">
            <dt>Spend change</dt>
            <dd>{signed(compactDollars(result.spendChange), result.spendChange)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Benchmark change</dt>
            <dd>{signed(compactDollars(result.benchmarkChange), result.benchmarkChange)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Medicare&apos;s net</dt>
            <dd>{compactDollars(result.scenario.medicareNet)}</dd>
          </div>
        </dl>

        {(admissionsChange !== 0 || snfChange !== 0) && (
          <p className="mt-4 rounded-md bg-muted p-3 text-footer text-muted-foreground">
            Reality check: across ACOs, changes in admissions and SNF stays this size went with{" "}
            {signed(compactDollars(observedChange), observedChange)} in gross savings, against{" "}
            {signed(compactDollars(-result.spendChange), -result.spendChange)} in the calculation
            above (all utilization levers). Benchmarks tend to move with admissions, and the SNF
            link is sensitive to outliers. An association, not a cause.
          </p>
        )}
        {result.riskCapped && (
          <p className="mt-3 text-footer text-muted-foreground">
            CMS&apos;s risk cap applies in this scenario.
          </p>
        )}
        {result.scenario.lossLimitBasis === "benchmark_only" && (
          <p className="mt-3 text-footer text-muted-foreground">
            The real loss could be smaller: the revenue-based loss limit can&apos;t be applied
            because participant revenue isn&apos;t public.
          </p>
        )}
        {baseline.payment.guardrail && (
          <p className="mt-3 text-footer text-muted-foreground">
            CMS&apos;s guardrail applied this year. The scenario keeps it in force, so it can&apos;t
            show new shared savings.
          </p>
        )}
        {!matches && (
          <p className="mt-3 text-footer text-muted-foreground">
            The starting point is the engine&apos;s figure; CMS reports {dollars(published)}.
          </p>
        )}
        <p className="mt-4 text-footer text-subtle">
          The range covers the returning-care assumption and the ED estimate only.
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-4"
          onClick={() => {
            setLevers(ZERO);
            setQuality(initial);
            setOffset(DEFAULT_OFFSET.base * 100);
            setCost("");
          }}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}
