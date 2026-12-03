import type { Metadata } from "next";
import { DotRows } from "@/components/dot-rows";
import { UseAndSavings } from "@/components/scatter";
import { Section } from "@/components/section";
import { TestSquares } from "@/components/test-squares";
import { MEASURES, models, performanceRows } from "@/lib/data";
import { tenths, times, typicalMove, type Estimate, type Point } from "@/lib/drivers";
import { compactDollars, count, percent, signed } from "@/lib/format";
import { median } from "@/lib/peers";
import { COMPOSITION, metricOf, type MetricKey } from "@/lib/performance";
import { splitColumn } from "@/lib/quality";
import { YEARS } from "@/lib/types";

export const metadata: Metadata = {
  title: "What matters and what doesn't",
  description:
    "Which ACO traits go with saving more, with every test shown, including the ones that found nothing. CMS public data, PY2022–25.",
};

const NAMES: Record<string, string> = {
  admissions: "Admissions",
  snf_discharges: "SNF stays",
  ed_not_admitted: "ED visits, not admitted",
  primary_care_visits: "Primary care visits",
  snf_length_of_stay: "SNF length of stay",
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
  ["snf_discharges", "SNF stays"],
  ["ed_not_admitted", "ED visits, not admitted"],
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
    text: "Detected with every ACO in, without nursing-home ACOs, without the extremes, and on ranks, always in the same direction.",
  },
  {
    key: "outliers",
    title: "Depends on how you ask",
    text: "Detected one way and not another. For admissions, SNF stays and ED visits, a small share of ACO-years with several times the usual use hides a pattern most others show. Nursing-home ACOs are part of that, not all of it.",
  },
  { key: "none", title: "Nothing detected", text: "Not found by any of the four." },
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

  const headlines = [
    {
      big: `${percent(fewest.y)} vs ${percent(most.y)}`,
      text: `Median PY${YEAR} savings rate of the tenth of ACOs with the fewest admissions, and the tenth with the most. Who they serve is part of the gap.`,
    },
    {
      big: `${compactDollars(Math.abs(ofAdmissions.gross))} of ${compactDollars(ofAdmissions.spend)}`,
      text: `When an ACO's admissions rise by a typical year's move, spend goes up ${compactDollars(ofAdmissions.spend)} a person. The benchmark goes up ${compactDollars(ofAdmissions.benchmark)}, so savings fall by only ${compactDollars(Math.abs(ofAdmissions.gross))}.`,
    },
    {
      big: `${jointHolds.length} of ${joint.drivers.length}`,
      text: `Drivers of savings rate that hold up however they're fit, with all of them in at once. ${couldChange.length === 1 ? "One is" : `${couldChange.length} are`} something an ACO could change: ${couldChange.map((d) => lower(NAMES[d.driver]!)).join(", ")}.`,
    },
    {
      big: `${held.length} of ${quality.n_tests}`,
      text: `Quality-measure links that hold up every way. ${heldSavings.length === 0 ? "None is" : `${heldSavings.length} are`} about savings.`,
    },
  ];

  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">What matters and what doesn&apos;t</h1>
      <p className="mt-4 max-w-3xl text-lead">
        {count(models.savings_rate_drivers.find((d) => d.driver === "admissions")!.n)} ACO-years,
        PY2022–25, with the drivers that showed nothing left in. Associations across ACOs; none of
        this proves cause.
      </p>

      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {headlines.map((h) => (
          <li key={h.text} className="rounded-card bg-accent-soft p-6">
            <p className="font-serif text-heading text-ink tabular-nums">{h.big}</p>
            <p className="mt-2 text-sm">{h.text}</p>
          </li>
        ))}
      </ul>

      <Section
        title="Do ACOs with lower use save more?"
        intro="For admissions, SNF stays and ED visits, mostly yes. A straight line through every ACO can miss it, because a few sit far out on their own and some of those save a lot. Click a dot to open that ACO."
        source={`CMS results_${YEAR}.csv, PY${YEAR} (Sav_rate, ADM, P_SNF_ADM, P_EDV_Vis − P_EDV_Vis_HOSP, P_EM_PCP_Vis). As published, no controls.`}
      >
        <UseAndSavings series={series} year={YEAR} />
      </Section>

      <Section
        title="Which ACOs save more"
        intro="Points of savings rate that go with one standard deviation more of each driver, one at a time, controlling for year and track. All twelve tested are here. Each is fit four ways, because a handful of extreme ACOs can make or hide a link. Each fit uses its own standard deviation, smaller without the extremes; the one named is for every ACO. 95% ranges, errors grouped by ACO; detected means it passes 5% after correcting for twelve tests."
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
          Read these as markers, not levers. Drivers that travel together share credit here: longer
          SNF stays go with saving more, which is no reason to lengthen them, and the link is gone
          once everything is in at once.
        </p>
      </Section>

      <Section
        title="All ten at once"
        intro={`The same drivers in one model, so none can borrow another's credit. Quality scores are left out, because their two regimes are never pooled. Shown without the extremes; the note says whether the joint result holds in all four fits. Fit on earlier years, the ten together explain ${percent(joint.holdout_2025.in_range.r2, 0)} of the differences among the ${joint.holdout_2025.in_range.n} PY${YEAR} ACOs inside the usual range, and ${percent(joint.holdout_2025.every_aco.r2, 0)} among all ${joint.holdout_2025.every_aco.n}. Most of what separates them isn't here.`}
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
          equal. Risk score growth raises the benchmark by rule, so part of its link is arithmetic.
          More primary care goes with saving more between ACOs, but when one ACO&apos;s visits
          change, its savings don&apos;t follow (next section).
        </p>
      </Section>

      <Section
        title="When an ACO's use changes"
        intro={`Dollars per person-year that go with a typical year's rise, from ${count(models.changes.spend.n)} year-over-year changes in ${models.changes.spend.clusters} ACOs. Each ACO is compared with itself, so fixed differences drop out. A typical rise is ${USE.map((k) => `${count(move[k])} ${lower(NAMES[k]!)}`).join(", ")} per 1,000 person-years.`}
        source="CMS results files, PY2022–25 (ABtotExp, ABtotBnchmk, BnchmkMinExp, ADM, P_SNF_ADM, P_EDV_Vis, P_EDV_Vis_HOSP, P_EM_PCP_Vis)."
      >
        <DotRows
          label="Dollars per person-year that go with a typical year's rise in use"
          min={-200}
          max={500}
          format={money}
          lines={[{ value: 0, label: "$0" }]}
          legend={[
            { kind: "hollow", label: "Spend" },
            { kind: "muted", label: "Benchmark" },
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
        <p className="mt-5 max-w-3xl">
          Most of the spend that goes with admissions shows up in the benchmark too, so savings move
          much less than spend. CMS updates the benchmark for risk and regional trends, and both can
          move when admissions do.
        </p>
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold text-accent">
            Per one more per 1,000 person-years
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
        title="Does the savings result hold up?"
        intro="The same gross savings model, refit five ways, for a typical year's rise. The admissions and SNF links keep their direction every time, but the SNF one shrinks by about three quarters without the extremes. Treat it as fragile."
        source="CMS results files, PY2022–25 (BnchmkMinExp, ADM, P_SNF_ADM, P_EDV_Vis, P_EDV_Vis_HOSP, P_EM_PCP_Vis)."
      >
        <DotRows
          label="Gross savings per person-year for a typical year's rise, five refits"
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
        title="Tested on a year the models never saw"
        intro={`Fit on changes through 2024, then scored on ${hold.spend.test_n} changes into PY2025: the share of differences between ACOs each model explains. Part of the spend fit is arithmetic, since spend is built partly from use. Savings are mostly something else.`}
        source="CMS results files, PY2022–25 (ABtotExp, ABtotBnchmk, BnchmkMinExp and the use fields above)."
      >
        <DotRows
          label="Share of variation explained, in sample and in PY2025"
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
            { kind: "solid", label: "PY2025, unseen" },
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
        title="Does better quality go with less use?"
        intro={`Each measure against admissions, SNF stays, ED visits and savings rate: ${quality.n_tests} tests, one square each. ${firm.length} find better-scoring ACOs differ from others, with and without the extremes, controlling for year, track, share dual, size and risk score. Then ${changeTested.length} could be repeated with each ACO compared with itself a year earlier. ${held.length} ${held.length === 1 ? "holds" : "hold"} up.`}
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
              What held: use per 1,000 person-years, per one standard deviation better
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
          admissions is partly arithmetic. ACOs may also differ in ways the controls miss, which is
          why links between ACOs shouldn&apos;t be read as payoffs from improving.
        </p>
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold text-accent">
            All {quality.n_tests} tests, including nothing detected
          </summary>
          <p className="mt-3 max-w-3xl text-footer text-subtle">
            Per 1,000 person-years, or points of savings rate, per one standard deviation better
            (lower-is-better measures are turned around). * detected between ACOs, with and without
            the extremes. ** also holds up year to year. The 2022–23 and 2024–25 files are never
            pooled, because CMS redefined measures for 2024. Not tested, under{" "}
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
    </div>
  );
}
