import type { Metadata } from "next";
import { Section } from "@/components/section";
import { models } from "@/lib/data";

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
    </div>
  );
}
