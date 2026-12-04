import type { Metadata } from "next";
import { DotRows } from "@/components/dot-rows";
import { UseAndSavings } from "@/components/scatter";
import { Section } from "@/components/section";
import { WithToc } from "@/components/toc";
import { TestSquares } from "@/components/test-squares";
import { MEASURES, models, performanceRows } from "@/lib/data";
import { tenths, times, typicalMove, type Estimate, type Point } from "@/lib/drivers";
import { compactDollars, count, percent, signed } from "@/lib/format";
import { median } from "@/lib/peers";
import { COMPOSITION, metricOf, type MetricKey } from "@/lib/performance";
import { splitColumn } from "@/lib/quality";
import { YEARS } from "@/lib/types";

export const metadata: Metadata = {
  title: "What goes with saving more",
  description:
    "Which ACO traits go with saving more, with every test shown, including the ones that found nothing. CMS public data, PY2022–25.",
};

const NAMES: Record<string, string> = {
  admissions: "Admissions",
  snf_discharges: "Nursing-facility stays",
  ed_not_admitted: "ER visits, not admitted",
  primary_care_visits: "Primary care visits",
  snf_length_of_stay: "Nursing-facility length of stay",
  snf_payment_per_stay: "SNF payment per stay",
  quality_2022_2023: "Quality score, 2022–23",
  quality_2024_2025: "Quality score, 2024–25",
  percent_dual: "Share dually eligible",
  log_person_years: "Size (log person-years)",
  low_revenue: "Low-revenue ACO",
  risk_ratio_aged_nondual: "Risk score growth, aged non-dual",
};

const UNITS: Record<string, (sd: number) => string> = {
  admissions: (sd) => `${count(sd)} per 1,000`,
  snf_discharges: (sd) => `${count(sd)} per 1,000`,
  ed_not_admitted: (sd) => `${count(sd)} per 1,000`,
  primary_care_visits: (sd) => `${count(sd)} per 1,000`,
  snf_length_of_stay: (sd) => `${sd.toFixed(1)} days`,
  snf_payment_per_stay: (sd) => `$${count(sd)}`,
  quality_2022_2023: (sd) => `${sd.toFixed(1)} points`,
  quality_2024_2025: (sd) => `${sd.toFixed(1)} points`,
  percent_dual: (sd) => `${(sd * 100).toFixed(0)} points`,
  risk_ratio_aged_nondual: (sd) => `${(sd * 100).toFixed(0)}%`,
};

const OUTCOMES: [string, string][] = [
  ["admissions", "Admissions"],
  ["snf_discharges", "Nursing-facility stays"],
  ["ed_not_admitted", "ER visits, not admitted"],
  ["savings_pct", "Savings rate, points"],
];

const measureName = (column: string) => {
  const { measure, collection } = splitColumn(column);
  return MEASURES[measure]!.name + (collection ? `, ${collection}` : "");
};

const lower = (label: string) => label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
const num = (n: number, d: number) => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(d)}`;
type Coefs = Record<string, { estimate: number; low: number; high: number }>;

const USE = ["admissions", "snf_discharges", "ed_not_admitted", "primary_care_visits"] as const;
const YEAR = YEARS[0];
const LTI = COMPOSITION.findIndex((c) => c.key === "share_lti");
const NURSING_HOME_SHARE = 0.1;

function points(key: MetricKey): Point[] {
  return performanceRows(YEAR).flatMap((r) => {
    const [x, y] = [r.value[key], r.value.savings_rate];
    if (x === null || x <= 0 || y === null) return [];
    const nursingHome = (r.composition?.[LTI] ?? 0) >= NURSING_HOME_SHARE;
    return [{ id: r.id, name: r.name, x, y, nursingHome }];
  });
}

const points2 = (n: number) => num(n, 2);
const money = (n: number) => signed(compactDollars(n), n);

const VERDICTS = [
  {
    key: "holds",
    title: "Holds up every way",
    text: "Found with every ACO in, without nursing-home ACOs, without the most extreme ACOs, and on ranks, always pointing the same way.",
  },
  {
    key: "outliers",
    title: "Depends on how you look",
    text: "Found one way and not another. For admissions, nursing-facility stays and ER visits, a small group of ACOs with several times the usual use hides a pattern the rest show. Nursing-home ACOs are part of that group, not all of it.",
  },
  { key: "none", title: "Nothing found", text: "None of the four ways found it." },
] as const;

export default function Drivers() {
  const series = USE.map((key) => {
    const m = metricOf(key);
    return { key, label: m.label, unit: m.unit, points: points(key) };
  });
  const admissionTenths = tenths(series[0]!.points);
  const [fewest, most] = [admissionTenths[0]!, admissionTenths.at(-1)!];

  // One typical year's move, so four measures on different scales can share an axis.
  const move = Object.fromEntries(
    USE.map((key) => [
      key,
      typicalMove(
        models.yearly_change[key].quantiles,
        median(series.find((s) => s.key === key)!.points.map((p) => p.x))!,
      ),
    ]),
  ) as Record<(typeof USE)[number], number>;
  const scaled = (c: Coefs, key: (typeof USE)[number]): Estimate => times(c[key]!, move[key]);
  const ofAdmissions = {
    spend: scaled(models.changes.spend.coefficients, "admissions").estimate,
    benchmark: scaled(models.changes.benchmark.coefficients, "admissions").estimate,
    gross: scaled(models.changes.gross.coefficients, "admissions").estimate,
  };

  const outcomes: [string, Coefs, "solid" | "hollow" | "muted"][] = [
    ["Spend", models.changes.spend.coefficients, "hollow"],
    ["Benchmark", models.changes.benchmark.coefficients, "muted"],
    ["Gross savings", models.changes.gross.coefficients, "solid"],
  ];
  const tests: [string, Coefs][] = [
    ["All ACOs", models.changes.gross.coefficients],
    ["Without extremes", models.sensitivity.gross.without_outliers.coefficients],
    ["Weighted by size", models.sensitivity.gross.weighted_by_person_years.coefficients],
    ["2024 to 2025 only", models.sensitivity.gross.only_2024_to_2025.coefficients],
    ["10,000+ person-years", models.sensitivity.gross.at_least_10000_person_years.coefficients],
  ];
  const clear = (c: Estimate) => c.low > 0 || c.high < 0;
  const drivers = models.savings_rate_drivers;
  const joint = models.joint_drivers;
  const jointHolds = joint.drivers.filter((d) => d.verdict === "holds");
  const couldChange = jointHolds.filter((d) => d.controllable);

  const quality = models.quality_measures;
  const firm = quality.tests.filter((t) => t.detectable && t.trimmed_detectable);
  const changeTested = quality.tests.filter((t) => t.change_p_value !== null);
  const held = quality.tests.filter((t) => t.holds_up);
  const heldSavings = held.filter((t) => t.outcome === "savings_pct");
  const qualityRows = [...new Set(quality.tests.map((t) => `${t.column}|${t.years}`))];
  const yearsLabel = (y: string) => y.replace("-20", "–");
  const hold = models.holdout_2025;
  const fits = [
    ["Spend", models.changes.spend.r2, hold.spend],
    ["Benchmark", models.changes.benchmark.r2, hold.benchmark],
    ["Gross savings", models.changes.gross.r2, hold.gross],
  ] as const;
  const cell = (c: Estimate, d: number) => (
    <>
      <span className="font-medium text-ink">{num(c.estimate, d)}</span>
      <span className="block text-footer text-subtle">
        {num(c.low, d)} to {num(c.high, d)}
        {clear(c) ? "" : " · no clear effect"}
      </span>
    </>
  );
  const digits = (k: string) => (k === "primary_care_visits" ? 2 : 1);

  const holds = drivers.filter((d) => d.verdict === "holds");
  const headlines = [
    {
      big: `${percent(fewest.y)} vs ${percent(most.y)}`,
      text: `The tenth of ACOs with the fewest hospital admissions saved a median ${percent(fewest.y)} of their target in ${YEAR}, and the tenth with the most saved ${percent(most.y)}. Who they serve is part of that.`,
    },
    {
      big: `${compactDollars(Math.abs(ofAdmissions.gross))} of ${compactDollars(ofAdmissions.spend)}`,
      text: `When an ACO's admissions rise by a typical year's amount, its spending goes up ${compactDollars(ofAdmissions.spend)} a person. Its target goes up ${compactDollars(ofAdmissions.benchmark)}, so its savings drop only ${compactDollars(Math.abs(ofAdmissions.gross))}.`,
    },
    {
      big: `${jointHolds.length} of ${joint.drivers.length}`,
      text: `traits still linked to savings when all ${joint.drivers.length} are weighed together. ${couldChange.length === 1 ? "Only one is" : `${couldChange.length} are`} in an ACO's hands: ${couldChange.map((d) => lower(NAMES[d.driver]!)).join(", ")}.`,
    },
    {
      big: `${held.length} of ${quality.n_tests}`,
      text: `links between a quality measure and use or savings survive every check. ${heldSavings.length === 0 ? "None involves" : `${heldSavings.length} involve`} savings.`,
    },
  ];

  return (
    <div className="page-container">
      <h1 className="max-w-3xl font-serif text-title text-ink">
        Lower use goes with bigger savings. Most of what separates ACOs is something else.
      </h1>
      <p className="mt-4 max-w-3xl text-lead">
        I tested {drivers.length} things that might explain why some ACOs save more than others,
        from hospital admissions to quality scores, across{" "}
        {count(drivers.find((d) => d.driver === "admissions")!.n)} ACO-years from 2022 to 2025. All
        of them are here, including the tests that found nothing. These are patterns across ACOs,
        not proof that changing one thing would change savings.
      </p>

      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {headlines.map((h) => (
          <li key={h.text} className="rounded-card bg-accent-soft p-6">
            <p className="font-serif text-heading text-ink tabular-nums">{h.big}</p>
            <p className="mt-2 text-sm">{h.text}</p>
          </li>
        ))}
      </ul>

      <WithToc>
        <Section
          toc="Use and savings"
          title="ACOs that use less hospital and nursing care tend to save more"
          intro="That holds for admissions, nursing-facility stays and ER visits. A few ACOs with very high use, many serving nursing-home residents, sit far out on their own and some of them save a lot, so a straight line through everyone hides the pattern. The medians of each tenth show it. Tap a dot to open that ACO."
          method="Rates as CMS published them, with no adjustment for who an ACO serves. Nursing-home ACOs are those with at least 10% of their people in long-term institutional care."
          source={`CMS results_${YEAR}.csv, PY${YEAR} (Sav_rate, ADM, P_SNF_ADM, P_EDV_Vis − P_EDV_Vis_HOSP, P_EM_PCP_Vis). As published, no controls.`}
        >
          <UseAndSavings series={series} year={YEAR} />
        </Section>

        <Section
          toc="Trait by trait"
          title={`${holds.length} of ${drivers.length} traits go with saving more, however they're checked`}
          intro="Each trait was tested on its own, four ways, because a few unusual ACOs can create a pattern or hide one. Each dot is how many points of savings rate go with a typical difference in that trait. Solid dots passed; hollow ones didn't."
          method={
            <>
              <p>
                Points of savings rate per standard deviation of each trait, one at a time,
                controlling for year and track. Each fit uses its own standard deviation, which is
                smaller without the extremes; the one named is for every ACO.
              </p>
              <p>
                Lines are 95% ranges, with errors grouped by ACO. A dot is solid when it passes 5%
                after correcting for {drivers.length} tests.
              </p>
            </>
          }
          source="CMS results files, PY2022–25 (Sav_rate and the fields named). Quality scores are never pooled across the 2024 change."
        >
          <div className="space-y-10">
            {VERDICTS.map((v) => {
              const rows = drivers.filter((d) => d.verdict === v.key);
              if (rows.length === 0) return null;
              return (
                <div key={v.key}>
                  <h3 className="text-link font-semibold text-ink">
                    {v.title} ({rows.length})
                  </h3>
                  <p className="mt-1 mb-4 max-w-3xl text-sm">{v.text}</p>
                  <DotRows
                    label={`${v.title}: points of savings rate per standard deviation`}
                    min={-1.2}
                    max={1.5}
                    format={points2}
                    lines={[{ value: 0, label: "0 points" }]}
                    legend={[
                      { kind: "solid", label: "Detected" },
                      { kind: "hollow", label: "Not detected" },
                    ]}
                    rows={rows.map((d) => ({
                      label: NAMES[d.driver] ?? d.driver,
                      note: `${d.controllable ? "An ACO could change it" : "Structural"}${UNITS[d.driver] ? ` · 1 SD is ${UNITS[d.driver]!(d.sd)}` : ""}`,
                      marks: (
                        [
                          ["Every ACO", d],
                          ["No nursing homes", d.checks.without_nursing_homes],
                          ["No extremes", d.checks.without_outliers],
                          ["On ranks", d.checks.ranks],
                        ] as const
                      ).map(([name, f]) => ({
                        name,
                        value: f.points_per_sd,
                        low: f.low,
                        high: f.high,
                        kind: f.detectable ? ("solid" as const) : ("hollow" as const),
                      })),
                    }))}
                  />
                </div>
              );
            })}
          </div>
          <p className="mt-6 max-w-3xl">
            Read these as markers, not levers. Drivers that travel together share credit here:
            longer nursing-facility stays go with saving more, which is no reason to lengthen them,
            and the link is gone once everything is in at once.
          </p>
        </Section>

        <Section
          toc="All together"
          title="Weighed together, they explain little of who saves"
          intro={`In one model with all ${joint.drivers.length}, so none can take another's credit, ${jointHolds.length} still hold up. Fit on earlier years, together they explain ${percent(joint.holdout_2025.in_range.r2, 0)} of the differences between typical ACOs in ${YEAR}, and ${percent(joint.holdout_2025.every_aco.r2, 0)} across all ${joint.holdout_2025.every_aco.n}. Most of what separates ACOs isn't in this data.`}
          method={`Quality scores are left out, because CMS changed them for 2024 and the two are never pooled. Shown without the most extreme ACOs; the note under each trait says whether it holds in all four fits. "Typical" means the ${joint.holdout_2025.in_range.n} ACOs inside the usual range.`}
          source="CMS results files, PY2022–25 (Sav_rate and the fields named)."
        >
          <DotRows
            label="Points of savings rate per standard deviation, alone and together"
            min={-1.2}
            max={1.5}
            format={points2}
            lines={[{ value: 0, label: "0 points" }]}
            legend={[
              { kind: "muted", label: "One at a time" },
              { kind: "solid", label: "Together, detected" },
              { kind: "hollow", label: "Together, not detected" },
            ]}
            rows={joint.drivers.map((d) => {
              const alone = drivers.find((x) => x.driver === d.driver)!.checks.without_outliers;
              const both = d.checks.without_outliers;
              return {
                label: NAMES[d.driver] ?? d.driver,
                note: `${VERDICTS.find((v) => v.key === d.verdict)!.title} · ${d.controllable ? "an ACO could change it" : "structural"}`,
                marks: [
                  {
                    name: "Alone",
                    value: alone.points_per_sd,
                    low: alone.low,
                    high: alone.high,
                    kind: "muted" as const,
                  },
                  {
                    name: "Together",
                    value: both.points_per_sd,
                    low: both.low,
                    high: both.high,
                    kind: both.detectable ? ("solid" as const) : ("hollow" as const),
                  },
                ],
              };
            })}
          />
          <p className="mt-5 max-w-3xl">
            Serving more dually eligible people goes with saving more, and more so once use is held
            equal. Risk score growth raises the spending target by rule, so part of its link is
            arithmetic. More primary care goes with saving more between ACOs, but when one
            ACO&apos;s visits change, its savings don&apos;t follow (next section).
          </p>
        </Section>

        <Section
          toc="Targets move too"
          title="When an ACO's admissions rise, its target rises too"
          intro={`Compare each ACO with itself from one year to the next. A typical rise in admissions adds ${compactDollars(ofAdmissions.spend)} a person in spending, but the target goes up ${compactDollars(ofAdmissions.benchmark)}, so savings fall only ${compactDollars(Math.abs(ofAdmissions.gross))}. Medicare updates targets for patients' risk and for regional trends, and both move when admissions do.`}
          method={`Dollars per person-year that go with a typical year's rise, from ${count(models.changes.spend.n)} year-over-year changes in ${models.changes.spend.clusters} ACOs. Comparing each ACO with itself drops out anything fixed about it. A typical rise is ${USE.map((k) => `${count(move[k])} ${lower(NAMES[k]!)}`).join(", ")} per 1,000 person-years.`}
          source="CMS results files, PY2022–25 (ABtotExp, ABtotBnchmk, BnchmkMinExp, ADM, P_SNF_ADM, P_EDV_Vis, P_EDV_Vis_HOSP, P_EM_PCP_Vis)."
        >
          <DotRows
            label="Dollars per person a year that go with a typical year's rise in use"
            min={-200}
            max={500}
            format={money}
            lines={[{ value: 0, label: "$0" }]}
            legend={[
              { kind: "hollow", label: "Spend" },
              { kind: "muted", label: "Target" },
              { kind: "solid", label: "Gross savings" },
            ]}
            rows={USE.map((k) => ({
              label: NAMES[k]!,
              marks: outcomes.map(([name, c, kind]) => {
                const s = scaled(c, k);
                return { name, kind, value: s.estimate, low: s.low, high: s.high };
              }),
            }))}
          />
          <details className="mt-4">
            <summary className="cursor-pointer font-semibold text-accent">
              For one more per 1,000 people a year
            </summary>
            <div className="mt-3 relative overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm tabular-nums">
                <thead>
                  <tr className="border-b text-left text-footer text-muted-foreground">
                    <th scope="col" className="py-2">
                      Change in
                    </th>
                    {outcomes.map(([name]) => (
                      <th scope="col" key={name}>
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {USE.map((k) => (
                    <tr key={k} className="border-b align-top">
                      <th scope="row" className="py-3 text-left font-medium text-ink">
                        {NAMES[k]}
                      </th>
                      {outcomes.map(([name, c]) => (
                        <td key={name} className="py-3">
                          {cell(c[k]!, digits(k))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Section>

        <Section
          toc="Does it hold up?"
          title="The admissions link survives every refit. The nursing-facility one is fragile."
          intro="The same savings model, refit five ways. Admissions and nursing-facility stays point the same way every time, but the nursing-facility link shrinks by about three quarters without the most extreme ACOs."
          method="Gross savings per person-year for a typical year's rise in each, refit on all ACOs, without the extremes, weighted by size, on 2024 to 2025 only, and on ACOs with at least 10,000 person-years. Solid dots have a 95% range clear of zero."
          source="CMS results files, PY2022–25 (BnchmkMinExp, ADM, P_SNF_ADM, P_EDV_Vis, P_EDV_Vis_HOSP, P_EM_PCP_Vis)."
        >
          <DotRows
            label="Savings per person a year for a typical year's rise, five refits"
            min={-220}
            max={160}
            format={money}
            lines={[{ value: 0, label: "$0" }]}
            legend={[
              { kind: "solid", label: "Range excludes zero" },
              { kind: "hollow", label: "Range includes zero" },
            ]}
            rows={USE.map((k) => ({
              label: NAMES[k]!,
              marks: tests.map(([name, c]) => {
                const s = scaled(c, k);
                return {
                  name,
                  value: s.estimate,
                  low: s.low,
                  high: s.high,
                  kind: clear(s) ? ("solid" as const) : ("hollow" as const),
                };
              }),
            }))}
          />
        </Section>

        <Section
          toc="Spending vs savings"
          title="Use explains spending much better than savings"
          intro={`Trained on 2022–24 and tested on ${YEAR}, the models explain ${percent(hold.spend.r2_out_of_sample, 0)} of the differences in spending but ${percent(hold.gross.r2_out_of_sample, 0)} of the differences in savings. Part of the spending fit is just arithmetic, since spending is partly made of the use being measured.`}
          method={`Share of variation explained, on the years the models were fit on and on ${hold.spend.test_n} changes into ${YEAR} they never saw.`}
          source="CMS results files, PY2022–25 (ABtotExp, ABtotBnchmk, BnchmkMinExp and the use fields above)."
        >
          <DotRows
            label="Share of the differences explained, in the years fitted and in 2025"
            min={0}
            max={1}
            format={(n) => percent(n, 0)}
            lines={[
              { value: 0, label: "0%" },
              { value: 0.5, label: "50%" },
              { value: 1, label: "100%" },
            ]}
            legend={[
              { kind: "hollow", label: "Years it was fit on" },
              { kind: "solid", label: "2025, held back" },
            ]}
            rows={fits.map(([label, r2, h]) => ({
              label,
              marks: [
                { name: "Fit", value: r2, kind: "hollow" as const },
                { name: "Unseen", value: h.r2_out_of_sample, kind: "solid" as const },
              ],
            }))}
          />
        </Section>

        <Section
          toc="Quality"
          title="Quality scores barely track use or savings"
          intro={`I tested every quality measure against admissions, nursing-facility stays, ER visits and savings rate: ${quality.n_tests} tests, one square each. ${firm.length} found that better-scoring ACOs differ from the rest. Only ${held.length} still held when each ACO was compared with itself a year earlier.`}
          method={`Each test controls for year, track, share dually eligible, size and risk score, and has to hold with and without the most extreme ACOs. ${changeTested.length} could be repeated year over year. Each family of tests is corrected for multiple testing at 5%.`}
          source="CMS results files, PY2022–25 (CAHPS, Measure and QualityID fields; ADM, P_SNF_ADM, P_EDV_Vis, BnchmkMinExp). Each family of tests is corrected for multiple testing at 5%."
        >
          <TestSquares
            rows={OUTCOMES.map(([key, name]) => {
              const t = quality.tests.filter((x) => x.outcome === key);
              const up = t.filter((x) => x.holds_up).length;
              const both = t.filter((x) => x.detectable && x.trimmed_detectable).length;
              return {
                label: name.replace(", points", ""),
                total: t.length,
                held: up,
                between: both - up,
              };
            })}
          />
          {held.length > 0 && (
            <div className="mt-8">
              <h3 className="mb-4 text-link font-semibold text-ink">
                What held: use per 1,000 people a year, for each standard deviation better
              </h3>
              <DotRows
                label="Links that hold up every way"
                min={-30}
                max={10}
                format={(n) => num(n, 1)}
                lines={[{ value: 0, label: "0" }]}
                legend={[
                  { kind: "hollow", label: "Between ACOs" },
                  { kind: "solid", label: "Same ACO, year to year" },
                ]}
                rows={held.map((t) => ({
                  label: measureName(t.column),
                  note: `${OUTCOMES.find(([k]) => k === t.outcome)![1]}, ${yearsLabel(t.years)}`,
                  marks: [
                    {
                      name: "Between ACOs",
                      value: t.estimate,
                      low: t.low,
                      high: t.high,
                      kind: "hollow" as const,
                    },
                    {
                      name: "Year to year",
                      value: t.change_estimate!,
                      low: t.change_low!,
                      high: t.change_high!,
                      kind: "solid" as const,
                    },
                  ],
                }))}
              />
            </div>
          )}
          <p className="mt-4 max-w-3xl">
            The unplanned admissions measure counts some of the same admissions, so its link to
            admissions is partly arithmetic. ACOs may also differ in ways the controls miss, which
            is why links between ACOs shouldn&apos;t be read as payoffs from improving.
          </p>
          <details className="mt-4">
            <summary className="cursor-pointer font-semibold text-accent">
              All {quality.n_tests} tests, including nothing detected
            </summary>
            <p className="mt-3 max-w-3xl text-footer text-subtle">
              Per 1,000 people a year, or points of savings rate, for each standard deviation better
              (lower-is-better measures are turned around). * detected between ACOs, with and
              without the extremes. ** also holds up year to year. The 2022–23 and 2024–25 files are
              never pooled, because CMS redefined measures for 2024. Not tested, under{" "}
              {quality.minimum_aco_years} ACO-years:{" "}
              {quality.untested
                .map((u) => `${measureName(u.column)} ${yearsLabel(u.years)} (${u.n})`)
                .join("; ")}
              .
            </p>
            <div className="mt-3 relative overflow-x-auto">
              <table className="w-full min-w-[52rem] text-sm tabular-nums">
                <thead>
                  <tr className="border-b text-left text-footer text-muted-foreground">
                    <th scope="col" className="py-2">
                      Measure
                    </th>
                    {OUTCOMES.map(([k, name]) => (
                      <th scope="col" key={k}>
                        {name}
                      </th>
                    ))}
                    <th scope="col">ACO-years</th>
                  </tr>
                </thead>
                <tbody>
                  {qualityRows.map((key) => {
                    const tests = quality.tests.filter((t) => `${t.column}|${t.years}` === key);
                    return (
                      <tr key={key} className="border-b align-top">
                        <th scope="row" className="py-2 text-left font-medium text-ink">
                          {measureName(tests[0]!.column)}
                          <span className="block text-footer font-normal text-subtle">
                            {yearsLabel(tests[0]!.years)}
                          </span>
                        </th>
                        {OUTCOMES.map(([k]) => {
                          const t = tests.find((x) => x.outcome === k)!;
                          return (
                            <td key={k} className="py-2">
                              {num(t.estimate, k === "savings_pct" ? 2 : 1)}
                              {t.holds_up ? "**" : t.detectable && t.trimmed_detectable ? "*" : ""}
                            </td>
                          );
                        })}
                        <td className="py-2">{tests[0]!.n.toLocaleString("en-US")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </Section>
      </WithToc>
    </div>
  );
}
