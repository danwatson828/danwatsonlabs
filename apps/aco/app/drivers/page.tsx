import type { Metadata } from "next";
import { Section } from "@/components/section";
import { MEASURES, models } from "@/lib/data";
import { splitColumn } from "@/lib/quality";

export const metadata: Metadata = { title: "What matters and what doesn't" };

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

const num = (n: number, d: number) => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(d)}`;
type Coefs = Record<string, { estimate: number; low: number; high: number }>;

export default function Drivers() {
  const outcomes: [string, Coefs][] = [
    ["Spend", models.changes.spend.coefficients],
    ["Benchmark", models.changes.benchmark.coefficients],
    ["Gross savings", models.changes.gross.coefficients],
  ];
  const tests: [string, Coefs][] = [
    ["All ACOs", models.changes.gross.coefficients],
    ["Without outliers", models.sensitivity.gross.without_outliers.coefficients],
    ["Weighted by size", models.sensitivity.gross.weighted_by_person_years.coefficients],
    ["2024 to 2025 only", models.sensitivity.gross.only_2024_to_2025.coefficients],
    ["10,000+ person-years", models.sensitivity.gross.at_least_10000_person_years.coefficients],
  ];
  const quality = models.quality_measures;
  const between = quality.tests.filter((t) => t.detectable);
  const changeTested = quality.tests.filter((t) => t.change_p_value !== null);
  const held = quality.tests.filter((t) => t.holds_up);
  const heldSavings = held.filter((t) => t.outcome === "savings_pct");
  const qualityRows = [...new Set(quality.tests.map((t) => `${t.column}|${t.years}`))];
  const yearsLabel = (y: string) => y.replace("-20", "–");
  const hold = models.holdout_2025;
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const cell = (c: { estimate: number; low: number; high: number }, d: number) => (
    <>
      <span className="font-medium text-ink">{num(c.estimate, d)}</span>
      <span className="block text-footer text-subtle">
        {num(c.low, d)} to {num(c.high, d)}
        {c.low < 0 && c.high > 0 ? " · no clear effect" : ""}
      </span>
    </>
  );
  const digits = (k: string) => (k === "primary_care_visits" ? 2 : 1);

  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">What matters and what doesn&apos;t</h1>
      <p className="mt-4 max-w-3xl text-lead">
        Associations across ACOs, PY2022–25, with the drivers that showed nothing left in. None of
        this proves cause.
      </p>

      <Section
        title="When an ACO's use changes"
        intro={`Dollars per person-year that go with one more per 1,000 person-years, from ${models.changes.spend.n.toLocaleString("en-US")} year-over-year changes in ${models.changes.spend.clusters} ACOs. 95% ranges, errors grouped by ACO.`}
        source="CMS results files, PY2022–25 (ABtotExp, ABtotBnchmk, BnchmkMinExp, ADM, P_SNF_ADM, P_EDV_Vis, P_EDV_Vis_HOSP, P_EM_PCP_Vis)."
      >
        <div className="overflow-x-auto">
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
              {Object.keys(models.changes.spend.coefficients).map((k) => (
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
        <p className="mt-4 max-w-3xl">
          Most of the spend that goes with admissions shows up in the benchmark too, so savings move
          much less than spend. Tested on PY2025, which the models hadn&apos;t seen, they explain{" "}
          {pct(hold.spend.r2_out_of_sample)} of differences between ACOs in spend changes but only{" "}
          {pct(hold.gross.r2_out_of_sample)} for gross savings. Part of the spend fit is arithmetic:
          spend is built partly from use.
        </p>
      </Section>

      <Section
        title="Does the savings result hold up?"
        intro="The gross savings model, refit five ways. The SNF link shrinks sharply without outliers, so treat it as fragile."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-footer text-muted-foreground">
                <th scope="col" className="py-2">
                  Change in
                </th>
                {tests.map(([name]) => (
                  <th scope="col" key={name}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.keys(models.changes.gross.coefficients).map((k) => (
                <tr key={k} className="border-b align-top">
                  <th scope="row" className="py-3 text-left font-medium text-ink">
                    {NAMES[k]}
                  </th>
                  {tests.map(([name, c]) => (
                    <td key={name} className="py-3">
                      {cell(c[k]!, digits(k))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Which ACOs save more"
        intro="Points of savings rate that go with one standard deviation more of each driver, one at a time, controlling for year and track. All twelve tested are listed. “Detected” means it passes a 5% test after correcting for testing several."
        source="CMS results files, PY2022–25 (Sav_rate and the fields named). Quality scores are never pooled across the 2024 change."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-footer text-muted-foreground">
                <th scope="col" className="py-2">
                  Driver
                </th>
                <th scope="col">Can an ACO change it?</th>
                <th scope="col">Points of savings rate</th>
                <th scope="col">Result</th>
                <th scope="col">ACO-years</th>
              </tr>
            </thead>
            <tbody>
              {models.savings_rate_drivers.map((d) => (
                <tr key={d.driver} className="border-b align-top">
                  <th scope="row" className="py-3 text-left font-medium text-ink">
                    {NAMES[d.driver] ?? d.driver}
                  </th>
                  <td className="py-3">{d.controllable ? "Plausibly" : "No, structural"}</td>
                  <td className="py-3">
                    <span className="font-medium text-ink">{num(d.points_per_sd, 2)}</span>
                    <span className="block text-footer text-subtle">
                      {num(d.low, 2)} to {num(d.high, 2)}
                    </span>
                  </td>
                  <td className="py-3">{d.detectable ? "Detected" : "Nothing detected"}</td>
                  <td className="py-3">{d.n.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Does better quality go with less use?"
        intro={`Each individual measure against admissions, SNF stays, ED visits and savings rate: ${quality.n_tests} tests. Better-scoring ACOs differ from others in ${between.length} of them, controlling for year, track, share dual, size and risk score. But in the ${changeTested.length} that could be repeated with each ACO compared with itself a year earlier, ${held.length} hold up, and ${heldSavings.length === 0 ? "none of those is" : `${heldSavings.length} of those are`} about savings.`}
        source="CMS results files, PY2022–25 (CAHPS, Measure and QualityID fields; ADM, P_SNF_ADM, P_EDV_Vis, BnchmkMinExp). Both families of tests are corrected for multiple testing at 5%."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm tabular-nums">
            <caption className="pb-2 text-left font-semibold text-ink">
              Links that hold up both ways: use per 1,000 person-years, per one standard deviation
              better
            </caption>
            <thead>
              <tr className="border-b text-left text-footer text-muted-foreground">
                <th scope="col" className="py-2">
                  Measure
                </th>
                <th scope="col">Goes with</th>
                <th scope="col">Between ACOs</th>
                <th scope="col">Same ACO, year to year</th>
              </tr>
            </thead>
            <tbody>
              {held.map((t) => (
                <tr key={`${t.column}${t.years}${t.outcome}`} className="border-b align-top">
                  <th scope="row" className="py-3 text-left font-medium text-ink">
                    {measureName(t.column)}
                    <span className="block text-footer font-normal text-subtle">
                      {yearsLabel(t.years)}
                    </span>
                  </th>
                  <td className="py-3">{OUTCOMES.find(([k]) => k === t.outcome)![1]}</td>
                  <td className="py-3">
                    {cell({ estimate: t.estimate, low: t.low, high: t.high }, 1)}
                  </td>
                  <td className="py-3">
                    {cell(
                      {
                        estimate: t.change_estimate!,
                        low: t.change_low!,
                        high: t.change_high!,
                      },
                      1,
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-3xl">
          The unplanned admissions measure counts some of the same admissions, so its link to
          admissions is partly arithmetic. Health and functional status describes patients as well
          as care. ACOs may also differ in ways the controls miss, which is why most links between
          ACOs shouldn&apos;t be read as payoffs from improving.
        </p>
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold text-accent">
            All {quality.n_tests} tests, including nothing detected
          </summary>
          <p className="mt-3 max-w-3xl text-footer text-subtle">
            Per 1,000 person-years, or points of savings rate, per one standard deviation better
            (lower-is-better measures are turned around). * detected between ACOs. ** also holds up
            year to year. The 2022–23 and 2024–25 files are never pooled, because CMS redefined
            measures for 2024. Not tested, under {quality.minimum_aco_years} ACO-years:{" "}
            {quality.untested
              .map((u) => `${measureName(u.column)} ${yearsLabel(u.years)} (${u.n})`)
              .join("; ")}
            .
          </p>
          <div className="mt-3 overflow-x-auto">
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
                            {t.holds_up ? "**" : t.detectable ? "*" : ""}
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
