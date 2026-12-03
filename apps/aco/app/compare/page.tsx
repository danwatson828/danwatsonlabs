import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/section";
import { acosIn, findAco } from "@/lib/data";
import { compactDollars, count, dollars, percent, trackName } from "@/lib/format";
import { median, peersOf } from "@/lib/peers";
import { YEARS, type AcoYear } from "@/lib/types";

export const metadata: Metadata = { title: "Compare ACOs" };

const ROWS: [string, (r: AcoYear) => number, (n: number) => string][] = [
  ["Beneficiaries", (r) => r.assigned_beneficiaries, count],
  ["Gross savings", (r) => r.benchmark_minus_expenditure, compactDollars],
  ["Savings rate", (r) => r.savings_rate, (n) => percent(n)],
  ["Earned or owed", (r) => r.earned_savings_loss, compactDollars],
  ["Earned, per person-year", (r) => r.earned_savings_loss / r.person_years, dollars],
  ["Spend, per person-year", (r) => r.expenditure_total / r.person_years, dollars],
  ["Quality score", (r) => r.quality_score, (n) => n.toFixed(1)],
  ["Admissions per 1,000", (r) => r.admissions, count],
  ["SNF stays per 1,000", (r) => r.snf_discharges, count],
  ["ED visits per 1,000, not admitted", (r) => r.ed_visits - r.ed_visits_admitted, count],
];

export default async function Compare({
  searchParams,
}: {
  searchParams: Promise<{ year?: string | string[]; ids?: string | string[] }>;
}) {
  const query = await searchParams;
  const year = YEARS.find((y) => String(y) === query.year) ?? YEARS[0];
  const ids = [...new Set(String(query.ids ?? "").split(","))].slice(0, 4);
  const acos = ids.flatMap((id) => findAco(id, year) ?? []);

  if (acos.length < 2) {
    return (
      <div className="page-container">
        <h1 className="font-serif text-title text-ink">Compare ACOs</h1>
        <p className="mt-4">
          Tick two to four ACOs in{" "}
          <Link href="/" className="font-semibold text-accent">
            the list
          </Link>{" "}
          to compare them.
        </p>
      </div>
    );
  }

  const groups = acos.map((a) => new Set([a, ...peersOf(a, acosIn(year))]));
  const peers = [...new Set(groups.flatMap((g) => [...g]))].filter((p) => !acos.includes(p));
  const cohort = (a: AcoYear) => (a.current_start_date >= "2024-01-01" ? "new" : "old");
  const mixedRules = new Set(acos.map(cohort)).size > 1;
  const mixedTracks = new Set(acos.map((a) => a.track)).size > 1;

  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">Compare ACOs, PY{year}</h1>
      {(mixedRules || mixedTracks) && (
        <p role="note" className="mt-5 max-w-3xl rounded-card border p-4">
          Not like for like:{" "}
          {[
            mixedRules &&
              "some agreements began before 2024 and use different benchmark and risk-cap rules",
            mixedTracks && "tracks differ, so sharing rates and limits differ",
          ]
            .filter(Boolean)
            .join("; ")}
          .
        </p>
      )}
      <Section
        title="Side by side"
        source={`CMS results_${year}.csv, PY${year} (N_AB, BnchmkMinExp, Sav_rate, EarnSaveLoss, ABtotExp, N_AB_Year_PY, QualScore, ADM, P_SNF_ADM, P_EDV_Vis, P_EDV_Vis_HOSP).`}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-right align-bottom">
                <th scope="col" className="py-2 text-left text-footer text-muted-foreground">
                  Measure
                </th>
                {acos.map((a) => (
                  <th key={a.aco_id} scope="col" className="py-2 pl-4">
                    <Link
                      href={`/aco/${a.aco_id}/${year}`}
                      className="text-ink underline-offset-4 hover:underline"
                    >
                      {a.aco_name}
                    </Link>
                    <span className="block text-footer font-normal text-subtle">
                      {trackName(a.track)}
                    </span>
                  </th>
                ))}
                <th scope="col" className="py-2 pl-4 text-ink">
                  Peer median
                  <span className="block text-footer font-normal text-subtle">
                    {peers.length} ACOs
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([label, get, show]) => {
                const mid = median(peers.map(get));
                return (
                  <tr key={label} className="border-b text-right">
                    <th scope="row" className="py-2.5 text-left font-medium text-ink">
                      {label}
                    </th>
                    {acos.map((a) => (
                      <td key={a.aco_id} className="pl-4">
                        {show(get(a))}
                      </td>
                    ))}
                    <td className="pl-4">{mid === null ? "–" : show(mid)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-footer text-subtle">
          Peers share a track family, revenue category and size band with at least one ACO shown.
        </p>
      </Section>
    </div>
  );
}
