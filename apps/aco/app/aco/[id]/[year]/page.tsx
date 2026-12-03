import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { calculatePayment, type PaymentResult } from "@dwl/mssp-rules";
import { Stat } from "@dwl/ui/components/stat";
import { Bars, type Bar } from "@/components/bars";
import { ScenarioPanel } from "@/components/scenario-panel";
import { Section } from "@/components/section";
import { engineMatches, grossModel, scenarioBaseline } from "@/lib/baseline";
import { acosIn, findAco, history, models, qualityOf } from "@/lib/data";
import { compactDollars, count, dollars, percent, signed, trackName } from "@/lib/format";
import { gaps, peersOf, sizeBand, trackFamily } from "@/lib/peers";
import { YEARS, type AcoYear } from "@/lib/types";

type Params = { params: Promise<{ id: string; year: string }> };

async function read({ params }: Params) {
  const { id, year: raw } = await params;
  const year = YEARS.find((y) => String(y) === raw);
  const aco = year && findAco(id, year);
  return aco ? { aco, year } : null;
}

// Rendered on first visit, then cached: there are 1,883 of these.
export const generateStaticParams = () => [];

export async function generateMetadata(props: Params): Promise<Metadata> {
  const found = await read(props);
  return { title: found ? `${found.aco.aco_name}, PY${found.year}` : "ACO not found" };
}

const RULE_TEXT: Record<PaymentResult["rule"], string> = {
  sharing_rate: "Paid its sharing rate from the first dollar.",
  payment_limit: "The payment limit capped it.",
  loss_rate: "Owes its shared loss rate.",
  loss_limit: "The loss limit capped what it owes.",
  below_minimum_savings_rate: "Savings fell short of the minimum savings rate.",
  within_minimum_loss_rate: "Losses were within the minimum loss rate, so nothing is owed.",
  quality_not_met: "It met neither quality standard, so it shares no savings.",
  guardrail_no_savings: "CMS's guardrail applied, so gains aren't shared.",
  one_sided_no_losses: "A one-sided ACO doesn't owe losses.",
  no_gap: "Spending equaled the benchmark.",
};

function waterfall(r: PaymentResult): Bar[] {
  const bar = (label: string, value: number, muted = true): Bar => ({
    label,
    value,
    muted,
    text: signed(compactDollars(value), muted ? value : 0),
  });
  const bars = [bar("Benchmark minus spend", r.gross, false)];
  const kept = r.gross - r.shared;
  if (Math.round(kept)) bars.push(bar("Not shared with the ACO", -kept));
  if (r.sequestration) bars.push(bar("Sequestration, 2%", -r.sequestration));
  if (r.limited) bars.push(bar("Limit", r.netSavings < 0 ? r.limited : -r.limited));
  if (r.disasterRelief) bars.push(bar("Disaster relief", r.disasterRelief));
  bars.push(bar(r.netSavings < 0 ? "Owed" : "Net savings", r.netSavings, false));
  return bars;
}

function trend(rows: AcoYear[]): Bar[] {
  return rows
    .filter((r) => typeof r.savings_rate === "number")
    .map((r) => ({
      label:
        r.period === "2019A"
          ? "2019 (Jul–Dec)"
          : r.period === "2019"
            ? "2019 (Jan start)"
            : r.period,
      value: r.savings_rate,
      text: percent(r.savings_rate),
      note: [trackName(String(r.track)), compactDollars(r.earned_savings_loss)].join(" · "),
      breakBefore:
        r.period === "2019"
          ? "PY2019 has two overlapping periods. They are never added together."
          : r.period === "2020"
            ? "PY2020 and PY2021 carry COVID-era adjustments."
            : r.period === "2024"
              ? "Benchmark rules and the quality standard changed for PY2024."
              : undefined,
    }));
}

export default async function AcoPage(props: Params) {
  const found = await read(props);
  if (!found) notFound();
  const { aco, year } = found;
  const baseline = scenarioBaseline(aco);
  const engine = calculatePayment(baseline.payment);
  const matches = engineMatches(aco.earned_savings_loss, engine.netSavings);
  const peers = peersOf(aco, acosIn(year));
  const { spend, use } = gaps(aco, peers);
  const past = history(aco.aco_id);
  const measures = qualityOf(aco.aco_id, year);
  const src = (fields: string) => `CMS ${aco.source_file}, PY${year} (${fields}).`;
  const perYear = (n: number) => dollars(n / aco.person_years);
  const flex = aco.earned_savings_loss_flex;

  return (
    <div className="page-container">
      <Link
        href={year === YEARS[0] ? "/" : `/year/${year}`}
        className="text-link font-semibold text-accent underline-offset-4 hover:underline"
      >
        ← All PY{year} ACOs
      </Link>
      <h1 className="mt-4 font-serif text-title text-ink">{aco.aco_name}</h1>
      <p className="mt-3">
        {aco.aco_id} · {trackName(aco.track)} ·{" "}
        {aco.risk_model === "two_sided" ? "two-sided" : "one-sided"} · {aco.revenue_category}{" "}
        revenue · {aco.service_area_states?.join(", ") ?? "service area not published"}
      </p>
      <nav aria-label="Performance year" className="mt-4">
        <ul className="flex flex-wrap gap-2">
          {YEARS.filter((y) => past.some((r) => r.performance_year === y)).map((y) => (
            <li key={y}>
              <Link
                prefetch={false}
                href={`/aco/${aco.aco_id}/${y}`}
                aria-current={y === year ? "page" : undefined}
                className="inline-block rounded-full border px-4 py-1.5 text-footer font-semibold text-muted-foreground hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-accent"
              >
                {y}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <dl className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          value={compactDollars(aco.benchmark_minus_expenditure)}
          label={`Gross savings: ${percent(aco.savings_rate)} of benchmark, ${perYear(aco.benchmark_minus_expenditure)} per person-year`}
        />
        <Stat
          value={compactDollars(aco.earned_savings_loss)}
          label={`${aco.earned_savings_loss < 0 ? "Owed" : "Earned"}: ${perYear(aco.earned_savings_loss)} per person-year`}
        />
        <Stat
          value={compactDollars(aco.benchmark_minus_expenditure - aco.earned_savings_loss)}
          label="Medicare's net: gross savings minus what the ACO earned"
        />
        <Stat
          value={aco.quality_score.toFixed(1)}
          label={`Quality score of 100. Standard ${aco.met_quality_standard ? "met" : aco.met_alternative_standard ? "not met; alternative met" : "not met"}`}
        />
      </dl>
      <p className="mt-4 text-footer text-subtle">
        Source: {src("BnchmkMinExp, Sav_rate, EarnSaveLoss, QualScore, Met_QPS, N_AB_Year_PY")}{" "}
        {count(aco.assigned_beneficiaries)} beneficiaries.
      </p>
      {typeof flex === "number" && (
        <p className="mt-2 text-footer text-subtle">
          This is a PC Flex ACO. With the PC Flex settlement it was paid {dollars(flex)}{" "}
          (EarnSaveLoss_FLEX). The figures here use the standard column.
        </p>
      )}

      <Section
        title="From gross savings to what the ACO keeps"
        intro={
          matches
            ? `${RULE_TEXT[engine.rule]} Benchmark ${dollars(aco.benchmark_total)}, spend ${dollars(aco.expenditure_total)}, minimum savings rate ${percent(aco.minimum_savings_rate, 2)}.`
            : undefined
        }
        source={src(
          "ABtotBnchmk, ABtotExp, MinSavPerc, FinalShareRate, FinalLossRate, DisAdj, EarnSaveLoss",
        )}
      >
        {matches ? (
          <Bars label="Payment steps" bars={waterfall(engine)} />
        ) : (
          <p className="rounded-card border p-4">
            CMS reports {dollars(aco.earned_savings_loss)}. The rules engine gives{" "}
            {dollars(engine.netSavings)}, so the steps aren&apos;t shown.{" "}
            {aco.mid_year_termination
              ? "This ACO left mid-year, which the engine doesn't model."
              : "The likely cause is a loss limit based on participant revenue, which CMS doesn't publish."}
          </p>
        )}
      </Section>

      <Section
        title="What if it changed?"
        intro="Change one lever or several. Everything else is held fixed, including the benchmark when utilization changes. These are calculations under the program's rules, not forecasts."
      >
        {aco.mid_year_termination ? (
          <p className="rounded-card border p-4">
            This ACO left the program mid-year, so scenarios aren&apos;t available.
          </p>
        ) : (
          <ScenarioPanel
            baseline={baseline}
            published={aco.earned_savings_loss}
            matches={matches}
            ed={models.changes.spend.coefficients.ed_not_admitted}
            observed={[
              grossModel(models.changes.gross),
              grossModel(models.sensitivity.gross.without_outliers),
            ]}
          />
        )}
      </Section>

      <Section
        title="Where it differs from peers"
        intro={`Compared with the median of ${peers.length} PY${year} ACOs: ${trackFamily(aco.track)}, ${aco.revenue_category} revenue, ${sizeBand(aco.assigned_beneficiaries)} beneficiaries. Not adjusted for risk or region, so a gap is a place to look, not proven savings.`}
        source={src([...spend, ...use].map((g) => g.field).join(", "))}
      >
        {peers.length < 5 ? (
          <p>Fewer than five peers, so no comparison is shown.</p>
        ) : (
          <div className="grid gap-10 lg:grid-cols-2">
            <table className="w-full text-sm tabular-nums">
              <caption className="pb-2 text-left font-semibold text-ink">
                Spend per person-year
              </caption>
              <thead>
                <tr className="border-b text-right text-footer text-muted-foreground">
                  <th scope="col" className="py-2 text-left">
                    Category
                  </th>
                  <th scope="col">This ACO</th>
                  <th scope="col">Peers</th>
                  <th scope="col">Gap, a year</th>
                </tr>
              </thead>
              <tbody>
                {spend.map((g) => (
                  <tr key={g.label} className="border-b text-right">
                    <th scope="row" className="py-2 text-left font-medium text-ink">
                      {g.label}
                    </th>
                    <td>{dollars(g.value)}</td>
                    <td>{g.peer === null ? "–" : dollars(g.peer)}</td>
                    <td className="font-medium text-ink">
                      {g.dollars === null ? "–" : signed(compactDollars(g.dollars), g.dollars)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="w-full text-sm tabular-nums">
              <caption className="pb-2 text-left font-semibold text-ink">
                Use per 1,000 person-years
              </caption>
              <thead>
                <tr className="border-b text-right text-footer text-muted-foreground">
                  <th scope="col" className="py-2 text-left">
                    Measure
                  </th>
                  <th scope="col">This ACO</th>
                  <th scope="col">Peers</th>
                  <th scope="col">Difference</th>
                </tr>
              </thead>
              <tbody>
                {use.map((g) => (
                  <tr key={g.label} className="border-b text-right">
                    <th scope="row" className="py-2 text-left font-medium text-ink">
                      {g.label}
                    </th>
                    <td>{count(g.value)}</td>
                    <td>{g.peer === null ? "–" : count(g.peer)}</td>
                    <td>
                      {g.peer ? signed(percent(g.value / g.peer - 1, 0), g.value - g.peer) : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="Quality measures"
        intro="Each measure beside the median of every ACO that reported it the same way this year. Reporting methods aren't comparable with each other, so they are never mixed. Measures this ACO has no rate for are left out."
        source={src("CAHPS, Measure and QualityID fields")}
      >
        {measures.length === 0 ? (
          <p>CMS publishes no individual measures for this ACO this year.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm tabular-nums">
              <thead>
                <tr className="border-b text-right text-footer text-muted-foreground">
                  <th scope="col" className="py-2 text-left">
                    Measure
                  </th>
                  <th scope="col">This ACO</th>
                  <th scope="col">Median</th>
                  <th scope="col">Compared with median</th>
                  <th scope="col">ACOs reporting</th>
                </tr>
              </thead>
              <tbody>
                {measures.map((m) => (
                  <tr key={m.column} className="border-b text-right align-top">
                    <th scope="row" className="py-2 text-left font-medium text-ink">
                      {m.name}
                      <span className="block text-footer font-normal text-subtle">
                        {[m.collection, m.lowerIsBetter && "lower is better", m.column]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </th>
                    <td className="py-2">{m.value.toFixed(1)}</td>
                    <td className="py-2">{m.median.toFixed(1)}</td>
                    <td className="py-2 font-medium text-ink">
                      {m.better === null ? "Same" : m.better ? "Better" : "Worse"}
                    </td>
                    <td className="py-2">{count(m.reporting)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 max-w-3xl text-footer text-subtle">
              Percentages or CAHPS scores out of 100, except unplanned admissions, which is the
              risk-standardized rate CMS reports. CMS says that rate may not represent Track E and
              ENHANCED ACOs overall from PY2024. A measure&apos;s rate doesn&apos;t change what the
              ACO earns unless it moves the total score across a quality standard, or the
              alternative standard is in use.
            </p>
          </div>
        )}
      </Section>

      <Section
        title="Savings rate over time"
        intro="Gross savings as a share of benchmark, with track and the amount earned or owed. Lines mark where a definition changed."
        source="CMS results files, PY2014–25 (Sav_rate, EarnSaveLoss), matched on ACO ID. PY2013 is left out because it covers 12 to 21 months."
      >
        <Bars label="Savings rate by performance year" bars={trend(past)} />
      </Section>
    </div>
  );
}
