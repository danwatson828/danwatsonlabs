import type { Metadata } from "next";
import { DotRows } from "@/components/dot-rows";
import { Section } from "@/components/section";
import {
  caseMix,
  closest,
  failures,
  marketProof,
  MODEL_NAMES,
  type ModelKey,
  type Outcome,
} from "@/lib/case-mix";
import { inSentence } from "@/lib/format";
import { marketWhy } from "@/lib/market";
import { COMPOSITION, METRICS, type Metric } from "@/lib/performance";

export const metadata: Metadata = {
  title: "Can use be risk adjusted?",
  description:
    "Models of admissions, SNF stays and ED visits tested on ACOs they never saw, and what passed. CMS public data, PY2022–25.",
};

const minus = (text: string) =>
  /^-0(\.0*)?%?$/.test(text) ? text.slice(1) : text.replace("-", "−");
const signedPct = (n: number) => minus(`${(n * 100).toFixed(0)}%`);
const two = (n: number) => minus(n.toFixed(2));
const off = (values: number[]) => Math.max(...values.map((v) => Math.abs(v - 1)));

const all: { metric: Metric; o: Outcome }[] = METRICS.flatMap((metric) => {
  const o = caseMix.outcomes[metric.key];
  return o ? [{ metric, o }] : [];
});
const use = all.filter((t) => t.metric.group === "Use");
const spend = all.filter((t) => t.metric.group !== "Use");
const tested = [...use, ...spend];
const MODELS = Object.keys(MODEL_NAMES).filter((k) => k !== "mean") as ModelKey[];
const usesCost = (k: ModelKey | null) => k === "cost_score" || k === "composition_cost";
const marketShown = marketProof.measures.filter((m) => m.result.shown);
const admissions = caseMix.outcomes.admissions!;
const outside = admissions.outside!;

function Verdicts({ rows }: { rows: typeof tested }) {
  return (
    <>
      {rows.map(({ metric, o }) => {
        const near = closest(o);
        const shown = o.models[o.chosen ?? near];
        const dropped = !o.chosen && o.chosen_before_added_rules;
        return (
          <tr key={metric.key} className="border-b align-top">
            <th scope="row" className="py-3 pr-4 text-left font-medium text-ink">
              {metric.label}
            </th>
            <td className="py-3 pr-4 font-semibold whitespace-nowrap">
              {o.chosen ? (
                <span className="text-accent">{MODEL_NAMES[o.chosen]}</span>
              ) : (
                <span className="text-ink">As published</span>
              )}
            </td>
            <td className="py-3 pr-4">
              {o.chosen
                ? `Passed every rule.${o.movement.published_to_chosen ? ` Moves ${signedPct(o.movement.published_to_chosen.over_20)} of ACOs by more than 20 percentiles.` : ""}`
                : `Closest was ${MODEL_NAMES[near].toLowerCase()}: ${failures(o.models[near]).join(", ")}.${dropped ? ` ${MODEL_NAMES[dropped]} passed the first rules and failed the later ones.` : ""}`}
            </td>
            <td className="py-3 pr-4 text-right">{signedPct(shown.r2)}</td>
            <td className="py-3 pr-4 text-right">{signedPct(shown.r2_2025)}</td>
            <td className="py-3 text-right">{signedPct(shown.reliability)}</td>
          </tr>
        );
      })}
    </>
  );
}

export default function CaseMixPage() {
  const useAdjusted = use.filter((t) => t.o.chosen);
  const useCost = use.filter((t) => usesCost(t.o.chosen));
  const spendCost = spend.filter((t) => usesCost(t.o.chosen));
  const names = (rows: typeof tested) =>
    rows.map((t) => t.metric.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())).join(", ");
  const t = admissions.cost_score.test;

  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">Can use be risk adjusted?</h1>
      <p className="mt-4 max-w-3xl text-lead">
        Risk scores are built to predict cost. Whether they say anything about admissions, SNF stays
        or ED visits has to be shown, so this tests it. Nothing in the app is adjusted unless it
        passes here.
      </p>

      <dl className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            [
              `${useCost.length} of ${use.length}`,
              "use measures where the cost score earned a place",
            ],
            [
              `${useAdjusted.length} of ${use.length}`,
              `use measures with any model that passed (${names(useAdjusted)})`,
            ],
            [
              `${spendCost.length} of ${spend.length}`,
              `spend measures where the cost score did earn one (${names(spendCost)})`,
            ],
            [
              caseMix.rows.toLocaleString("en-US"),
              `ACO-years from ${caseMix.acos} ACOs, PY2022–25, every model scored on ACOs it never saw`,
            ],
          ] as const
        ).map(([value, label]) => (
          <div key={label}>
            <dt className="sr-only">{label}</dt>
            <dd>
              <span className="block font-serif text-stat text-ink tabular-nums">{value}</span>
              <span className="mt-1 block text-sm">{label}</span>
            </dd>
          </div>
        ))}
      </dl>

      <Section
        title="The verdicts"
        intro="The simplest model that passed every rule, or the published rate. Where nothing passed, the numbers are for the model that came closest."
        source="CMS PY2022–25 results files. Rules and method: docs/methods/aco-case-mix.md."
      >
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[52rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-footer text-muted-foreground">
                <th scope="col" className="py-2">
                  Measure
                </th>
                <th scope="col">Shown as</th>
                <th scope="col">Why</th>
                <th scope="col" className="pr-4 text-right">
                  Spread explained
                </th>
                <th scope="col" className="pr-4 text-right">
                  In PY2025, unseen
                </th>
                <th scope="col" className="text-right">
                  Real, not noise
                </th>
              </tr>
            </thead>
            <tbody>
              <Verdicts rows={use} />
              <Verdicts rows={spend} />
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="What the cost score adds"
        intro="How much held-out error the composite HCC score removes on top of age, sex, dual, disabled, ESRD and institutionalized shares. It needed 5%, with the whole interval above zero, just to be considered."
        source="CMS PY2022–25 results files. Rules and method: docs/methods/aco-case-mix.md."
      >
        <DotRows
          label="Share of held-out error removed by the cost score, by measure"
          rows={tested.map(({ metric, o }) => ({
            label: metric.label,
            marks: [
              {
                name: "Error removed",
                value: o.cost_score.gain.reduction,
                low: o.cost_score.gain.low,
                high: o.cost_score.gain.high,
                kind:
                  o.cost_score.gain.reduction >= 0.05 && o.cost_score.gain.low > 0
                    ? "solid"
                    : "hollow",
              },
            ],
          }))}
          min={-0.05}
          max={0.4}
          format={signedPct}
          lines={[
            { value: 0, label: "0" },
            { value: 0.05, label: "" },
          ]}
          legend={[
            { kind: "solid", label: "5% or more, interval above zero" },
            { kind: "hollow", label: "Too little" },
          ]}
        />
      </Section>

      <Section
        title="Sickness or coding?"
        intro={`Predicting isn't enough: ACOs that code more may also use more. If the score measures sickness, an ACO whose score rises should see its use rise too. Comparing ACOs, a 1% higher score goes with ${two(t.between.estimate)}% more admissions. When one ACO's score rises 1%, admissions rise ${two(t.within.estimate)}%. But where membership held within 5%, they rise ${two(t.within_stable.estimate)}%, under half. Coding growth would look like that, so admissions lost the score.`}
        source="Regressions on log rates with year effects and composition held equal, errors clustered by ACO, 95% intervals."
      >
        <DotRows
          label="Percent change in each measure for a 1% higher cost score"
          rows={tested
            .filter(({ o }) => o.models.composition_cost.r2 > o.models.composition.r2)
            .map(({ metric, o }) => ({
              label: metric.label,
              note: o.cost_score.earned ? "Passed" : "Failed",
              marks: (
                [
                  ["Between ACOs", "between", "hollow"],
                  ["Within an ACO", "within", "muted"],
                  ["Within, stable membership", "within_stable", "solid"],
                ] as const
              ).map(([name, key, kind]) => {
                const c = o.cost_score.test[key];
                return { name, kind, value: c.estimate, low: c.low, high: c.high };
              }),
            }))}
          min={-0.5}
          max={2.6}
          format={two}
          lines={[{ value: 0, label: "No link" }]}
          legend={[
            { kind: "hollow", label: "Between ACOs" },
            { kind: "muted", label: "Within an ACO, year to year" },
            { kind: "solid", label: "Within, membership within 5%" },
          ]}
        />
        <p className="mt-4 max-w-3xl text-footer text-subtle">
          Measures where the score didn&apos;t improve on composition are left out; they had already
          failed. Noise in small changes could also pull the stable-membership figures toward zero.
          Checked the other way too: last year&apos;s admissions don&apos;t predict this year&apos;s
          score ({two(t.use_feeds_score.estimate)}, {two(t.use_feeds_score.low)} to{" "}
          {two(t.use_feeds_score.high)}).
        </p>
      </Section>

      <Section
        title="Every model tried"
        intro="Share of the spread between ACOs each model explains, on ACOs it never saw. Filled passed every rule. A high score isn't enough: SNF stays are explained well, but the models are off for small and large ACOs."
        source="CMS PY2022–25 results files. Rules and method: docs/methods/aco-case-mix.md."
      >
        <DotRows
          label="Held-out share of spread explained, by measure and model"
          rows={tested.map(({ metric, o }) => ({
            label: metric.label,
            marks: MODELS.map((k) => ({
              name: MODEL_NAMES[k],
              value: o.models[k].r2,
              low: o.models[k].r2_low,
              high: o.models[k].r2_high,
              kind: failures(o.models[k]).length === 0 ? ("solid" as const) : ("hollow" as const),
            })),
          }))}
          min={-0.05}
          max={0.75}
          format={signedPct}
          lines={[
            { value: 0, label: "0" },
            { value: 0.2, label: "20% needed" },
          ]}
          legend={[
            { kind: "solid", label: "Passed every rule" },
            { kind: "hollow", label: "Failed at least one" },
          ]}
        />
        <p className="mt-4 text-footer text-subtle">95% intervals from resampling ACOs.</p>
      </Section>

      <Section
        title="Against a rate CMS adjusted itself"
        intro={`CMS publishes one risk-standardized admission rate, for people with multiple chronic conditions, built from patient records. If our adjustment removed case mix, adjusted admissions should agree with it better than published ones do. They don't. ${MODEL_NAMES.composition} agrees worse, and adding the cost score only gets back to where the published rate started.`}
        source={`CMS results files, ${outside.measure}, ${outside.n.toLocaleString("en-US")} ACO-years with both. No such rate exists for the other measures, so none of them has this check.`}
      >
        <DotRows
          label="Correlation with CMS's risk-standardized admission rate"
          rows={(["mean", ...MODELS] as ModelKey[]).map((k) => {
            const g = outside.gain_over_published[k];
            return {
              label: MODEL_NAMES[k],
              marks: [
                {
                  name: "Agreement",
                  value: outside.agreement[k].estimate,
                  low: outside.agreement[k].low,
                  high: outside.agreement[k].high,
                  kind: g && g.low > 0 ? ("solid" as const) : ("hollow" as const),
                },
              ],
            };
          })}
          min={0.2}
          max={0.7}
          format={two}
          lines={[{ value: outside.agreement.mean.estimate, label: "As published" }]}
          legend={[
            { kind: "solid", label: "Better than published" },
            { kind: "hollow", label: "No better" },
          ]}
        />
        <p className="mt-4 max-w-3xl text-footer text-subtle">
          The cost score alone agrees a little better, but it fails three other rules, and
          CMS&apos;s rate uses diagnoses too, so both move with coding. This check is strong
          evidence against adjusting admissions here, not proof the published rate is fair.
        </p>
      </Section>

      <Section
        title="Calibration of what passed"
        intro="Actual divided by expected, in fifths of ACOs from lowest to highest predicted. 1.00 is perfect; beyond 0.95 to 1.05 fails. The last column is the worst error across quarters of dual, under-65, 85+ and institutionalized share, and thirds of size."
        source="CMS PY2022–25 results files. Rules and method: docs/methods/aco-case-mix.md."
      >
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-right text-footer text-muted-foreground">
                <th scope="col" className="py-2 text-left">
                  Measure
                </th>
                {["Lowest", "2", "3", "4", "Highest"].map((f) => (
                  <th key={f} scope="col">
                    {f}
                  </th>
                ))}
                <th scope="col">Slope</th>
                <th scope="col">Typical miss</th>
                <th scope="col">Worst group</th>
              </tr>
            </thead>
            <tbody>
              {tested.flatMap(({ metric, o }) => {
                const m = o.chosen && o.models[o.chosen];
                if (!m) return [];
                return [
                  <tr key={metric.key} className="border-b text-right">
                    <th scope="row" className="py-2 text-left font-medium text-ink">
                      {metric.label}
                    </th>
                    {m.by_fifth!.map((v, i) => (
                      <td key={i}>{v.toFixed(2)}</td>
                    ))}
                    <td>{m.slope!.toFixed(2)}</td>
                    <td>{(m.typical_error * 100).toFixed(1)}%</td>
                    <td>{(off(Object.values(m.by_group).flat()) * 100).toFixed(1)}%</td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Similar patients, without a model"
        intro="The other way to compare fairly is to pick ACOs that serve similar people and leave the rates alone. Each ACO's 30 nearest are the ones whose shares differ least. This is how far the group is from the ACO, against how far all ACOs are, in standard deviations."
        source="CMS PY2022–25 results files (N_Ben_Age, N_Ben_Female, Perc_Dual, Perc_LTI, N_AB_Year by enrollment type)."
      >
        <DotRows
          label="Average gap from comparison group, in standard deviations"
          rows={COMPOSITION.map((c) => ({
            label: c.label,
            marks: [
              {
                name: "Its 30 nearest",
                value: caseMix.balance[c.key]!.similar,
                kind: "solid" as const,
              },
              { name: "All ACOs", value: caseMix.balance[c.key]!.all, kind: "hollow" as const },
            ],
          }))}
          min={0}
          max={0.8}
          format={two}
          lines={[{ value: 0, label: "0" }]}
          legend={[
            { kind: "solid", label: "Its 30 nearest" },
            { kind: "hollow", label: "All ACOs" },
          ]}
        />
        <p className="mt-4 max-w-3xl text-footer text-subtle">
          Closer on every share, not identical. About one ACO in ten has no group: part-year, under
          5,000 person-years, 10% or more long-term institutionalized, or unlike any other ACO.
        </p>
      </Section>

      <Section
        id="market"
        title="Is it the ACO, or where it is?"
        intro={`The two can't be told apart with this data. What can be tested is whether the rate for everyone in Original Medicare in an ACO's counties says anything about the ACO's own, beyond who it serves. For ${marketShown.length} of ${marketProof.measures.length} measures it passed every rule, so both are shown side by side. Nothing is adjusted, and no share of a gap is put down to the area.`}
        source={`CMS PY2022–24 results files, Number of ACO Assigned Beneficiaries by County 2022–24, and Medicare Geographic Variation by county 2022–24. ${marketProof.rows.toLocaleString("en-US")} ACO-years, ${marketProof.acos} ACOs. Rules and method: docs/methods/aco-market.md.`}
      >
        <DotRows
          label="Percent change in an ACO's rate for a 1% higher rate in its counties"
          rows={marketProof.measures.map(({ label, result }) => ({
            label,
            note: result.shown ? "Shown" : "Not shown",
            marks: (
              [
                ["Every ACO", "slope", "hollow"],
                ["Under 10%", "slope_small_part", "muted"],
                ["Its own people out", "slope_without_itself", "solid"],
              ] as const
            ).map(([name, key, kind]) => {
              const c = result[key];
              return { name, kind, value: c.estimate, low: c.low, high: c.high };
            }),
          }))}
          min={0}
          max={1.2}
          format={two}
          lines={[
            { value: 0, label: "No link" },
            { value: 1, label: "One for one" },
          ]}
          legend={[
            { kind: "hollow", label: "Every ACO" },
            { kind: "muted", label: "ACOs with under 10% of their counties' people" },
            { kind: "solid", label: "With the ACO's own people taken out of its counties" },
          ]}
        />
        <p className="mt-4 max-w-3xl text-footer text-subtle">
          Percent change in an ACO&apos;s rate for a 1% higher rate in its counties, composition
          held equal, errors clustered by ACO, 95% intervals. An ACO&apos;s own people are a median{" "}
          {signedPct(marketProof.ownShare)} of its counties&apos;, so part of the link is the ACO
          seeing itself. The solid dot takes them out, and assumes its rate is the same in every
          county.
        </p>
        <div className="relative mt-8 overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-footer text-muted-foreground">
                <th scope="col" className="py-2">
                  Measure
                </th>
                <th scope="col" className="pr-4 whitespace-nowrap">
                  PY2022–24
                </th>
                <th scope="col">PY2025, with 2024 counties</th>
                <th scope="col">Why</th>
                <th scope="col" className="text-right">
                  Spread explained, PY2024
                </th>
              </tr>
            </thead>
            <tbody>
              {marketProof.measures.map(({ key, label, result }) => (
                <tr key={key} className="border-b align-top">
                  <th scope="row" className="py-3 pr-4 text-left font-medium text-ink">
                    {label}
                  </th>
                  {[result.shown, result.may_lag].map((ok, i) => (
                    <td key={i} className="py-3 pr-4 font-semibold whitespace-nowrap">
                      <span className={ok ? "text-accent" : "text-ink"}>
                        {ok ? "Shown" : "Nothing"}
                      </span>
                    </td>
                  ))}
                  <td className="py-3 pr-4">{marketWhy(result)}</td>
                  <td className="py-3 text-right whitespace-nowrap">
                    {signedPct(result.by_year["2024"]!.composition)} →{" "}
                    {signedPct(result.by_year["2024"]!.with_market)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-6 max-w-3xl list-disc space-y-2 pl-5">
          <li>
            <strong className="text-ink">Three rules came after the first run,</strong> when every
            measure had passed the first set. They can only take a pass away, and they took{" "}
            {marketProof.measures
              .filter((m) => !m.result.shown)
              .map((m) => inSentence(m.label))
              .join(" and ")}
            , both narrowly.
          </li>
          <li>
            <strong className="text-ink">It runs both ways.</strong> A high-use area may be why an
            ACO is high, or high-use ACOs may be why the area is. A hard area excuses nothing, and
            benchmarks already carry a regional part.
          </li>
          <li>
            <strong className="text-ink">The two rates count different people.</strong> Assigned
            people saw a primary care clinician, and a county&apos;s rate leaves out Medicare
            Advantage. So levels are never compared, only each one&apos;s ratio to its own typical.
          </li>
        </ul>
      </Section>

      <Section title="What to keep in mind">
        <ul className="max-w-3xl list-disc space-y-2 pl-5">
          <li>
            <strong className="text-ink">The rules came first.</strong> Out-of-sample fit,
            calibration, fairness by group and the cost score test were set before these models were
            fit. I had already seen the fit of one earlier model.
          </li>
          <li>
            <strong className="text-ink">Three rules came later,</strong> after the first results:
            passing on 9 of 10 ways of splitting the ACOs, the stable-membership test, and the check
            against CMS&apos;s rate. They can only remove an adjustment. Under the first rules
            alone, admissions would have been adjusted with the cost score.
          </li>
          <li>
            <strong className="text-ink">Passing isn&apos;t proof of fairness.</strong> These are
            ACO-level shares, not patients. Prices, supply and deaths aren&apos;t in them, and a
            model that predicts well can still adjust away real performance, above all through dual
            status.
          </li>
          <li>
            <strong className="text-ink">Race and geography aren&apos;t inputs.</strong> Local
            practice is part of what is being compared. An ACO&apos;s counties are shown beside some
            rates, never inside them.
          </li>
          <li>
            <strong className="text-ink">
              Flexible composition is the least transparent model,
            </strong>{" "}
            with squares and interactions. It is used only where the plain version failed or was
            clearly less accurate.
          </li>
        </ul>
      </Section>
    </div>
  );
}
