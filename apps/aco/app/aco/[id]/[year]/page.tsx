import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { calculatePayment, type PaymentResult } from "@dwl/mssp-rules";
import { Stat } from "@dwl/ui/components/stat";
import { Bars, type Bar } from "@/components/bars";
import { MarketPanels } from "@/components/market";
import { PercentileStrip } from "@/components/percentile-strip";
import { Performance } from "@/components/performance";
import { Section } from "@/components/section";
import { Trend, type TrendPoint } from "@/components/trend";
import type { Closing } from "@/lib/closing";
import { engineMatches, scenarioBaseline } from "@/lib/baseline";
import { proofs } from "@/lib/case-mix";
import {
  caseMixOf,
  ED_COST,
  findAco,
  GROSS_MODELS,
  history,
  marketOf,
  models,
  performanceRows,
  qualityOf,
  upsideOf,
} from "@/lib/data";
import {
  compactDollars,
  count,
  dollars,
  inSentence,
  percent,
  signed,
  trackName,
} from "@/lib/format";
import { MARKET_FIELDS, NO_FIGURE, notShown } from "@/lib/market";
import { choosePeers, DEFAULT_CRITERIA, metricOf, ordinal, standing } from "@/lib/performance";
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
  if (!found) return { title: "ACO not found" };
  const { aco, year } = found;
  const paid = aco.earned_savings_loss;
  const result =
    paid === 0
      ? "nothing earned or owed"
      : `${compactDollars(Math.abs(paid))} ${paid < 0 ? "owed" : "earned"}`;
  return {
    title: `${aco.aco_name}, PY${year}`,
    description: `${percent(aco.savings_rate)} savings rate and ${result} in PY${year}. Where ${aco.aco_name} stands against peers, and what closing the gaps would be worth. CMS public data.`,
  };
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
  const past = history(aco.aco_id);
  const measures = qualityOf(aco.aco_id, year).sort(
    (a, b) => (b.percentile ?? -1) - (a.percentile ?? -1),
  );
  const points: TrendPoint[] = past
    .filter((r) => r.performance_year >= 2022)
    .map((r) => {
      const all = performanceRows(r.performance_year, aco.aco_id);
      const me = all.find((x) => x.id === aco.aco_id)!;
      return {
        year: r.performance_year,
        value: r.savings_rate,
        note: `${trackName(r.track)} · ${compactDollars(r.earned_savings_loss)}`,
        standing: standing(me, choosePeers(me, all, DEFAULT_CRITERIA), metricOf("savings_rate")),
      };
    });
  const market = marketOf(aco.aco_id, year);
  const left = notShown(models.market.measures, market.marketYear < year);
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

      <Performance
        key={`${aco.aco_id}-${year}`}
        id={aco.aco_id}
        year={year}
        rows={performanceRows(year, aco.aco_id)}
        mine={caseMixOf(aco.aco_id, year)}
        proof={proofs}
        scenario={{
          baseline,
          published: aco.earned_savings_loss,
          matches,
          ended: aco.mid_year_termination,
          listed: upsideOf(aco, year)?.net ?? null,
          ed: ED_COST,
          observed: GROSS_MODELS,
          yearly: models.yearly_change,
          closing: models.gap_closing as unknown as Closing,
        }}
      />

      <Section
        title="The area it serves"
        intro={
          market.reason
            ? "Is it the ACO, or where it is? The data can't say, but for most ACOs it can put the two side by side."
            : "Is it the ACO, or where it is? The data can't say, but it can put the two side by side. Each dot is an ACO: up is its own rate, right is the rate for everyone in Original Medicare in the counties its people live in. Both are against the typical ACO's. Percentiles, peers and dollars on this page don't change."
        }
        source={`${src(market.keys.map((k) => MARKET_FIELDS[k]).join(", "))} CMS Number of ACO Assigned Beneficiaries by County, ${market.marketYear}. CMS Medicare Geographic Variation by county, ${market.marketYear}.`}
      >
        {market.reason ? (
          <p className="max-w-3xl rounded-card border p-4">{NO_FIGURE[market.reason]}</p>
        ) : (
          <>
            {market.marketYear < year && (
              <p className="mb-8 max-w-3xl rounded-card bg-slot px-4 py-3">
                <strong className="text-ink">The county figures are a year old.</strong> CMS
                hasn&apos;t published {year} yet, so they are {market.marketYear}.
              </p>
            )}
            <MarketPanels
              key={`${aco.aco_id}-${year}`}
              keys={market.keys}
              ids={market.ids}
              names={market.names}
              rates={market.rates}
              id={aco.aco_id}
              year={year}
              marketYear={market.marketYear}
            />
          </>
        )}
        <p className="mt-6 max-w-3xl text-footer text-subtle">
          {market.ownShare !== null && (
            <>
              {percent(market.ownShare, 0)} of the Original Medicare people in its counties are its
              own, so each county figure is partly the ACO itself. An ACO beyond the ends of a scale
              is drawn at the edge.{" "}
            </>
          )}
          Not shown in any year: {left.failed.map(inSentence).join(" and ")}, which failed a test.{" "}
          {left.stale.length > 0 &&
            `Not shown for PY${year}: ${left.stale.map(inSentence).join(" and ")}, where a year-old county figure isn't close enough. `}
          <Link
            href="/case-mix#market"
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            The tests, passed and failed
          </Link>
        </p>
      </Section>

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
        title="Quality measures"
        intro="Percentile among every ACO that reported the measure the same way this year, best first. Reporting methods aren't comparable with each other, so they are never mixed. Measures this ACO has no rate for are left out."
        source={src("CAHPS, Measure and QualityID fields")}
      >
        {measures.length === 0 ? (
          <p>CMS publishes no individual measures for this ACO this year.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm tabular-nums md:min-w-[46rem]">
              <thead>
                <tr className="border-b text-right text-footer text-muted-foreground">
                  <th scope="col" className="py-2 text-left">
                    Measure
                  </th>
                  <th scope="col">This ACO</th>
                  <th scope="col">Median</th>
                  <th scope="col" className="hidden md:table-cell">
                    Best tenth
                  </th>
                  <th scope="col" className="hidden md:table-cell">
                    ACOs reporting
                  </th>
                  <th scope="col" className="pl-3 md:w-72 md:pl-8 md:text-left">
                    Percentile<span className="hidden md:inline">, 100 is best</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {measures.map((m) => (
                  <tr key={m.column} className="border-b text-right">
                    <th scope="row" className="py-3 text-left font-medium text-ink">
                      {m.name}
                      <span className="block text-footer font-normal text-subtle">
                        {[m.collection, m.lowerIsBetter && "lower is better", m.column]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </th>
                    <td className="font-medium text-ink">{m.value.toFixed(1)}</td>
                    <td>{m.median.toFixed(1)}</td>
                    <td className="hidden md:table-cell">{m.bestTenth.toFixed(1)}</td>
                    <td className="hidden md:table-cell">{count(m.reporting)}</td>
                    <td className="pl-3 md:pl-8 md:text-left">
                      {m.percentile === null ? (
                        "Too few reporting"
                      ) : (
                        <>
                          <span className="font-semibold text-ink md:hidden">
                            {ordinal(m.percentile)}
                          </span>
                          <span className="hidden md:block">
                            <PercentileStrip percentile={m.percentile} />
                          </span>
                        </>
                      )}
                    </td>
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
        intro={`The dot is this ACO. The shaded bar is the middle half of that year's peers, the tick their median, and the thin line runs from the 10th to the 90th percentile. Peers share its track family, revenue category and size that year. Benchmark rules changed for PY2024, so compare standing across that line, not the rate.`}
        source="CMS results files, PY2014–25 (Sav_rate, EarnSaveLoss), matched on ACO ID."
      >
        <Trend points={points} />
        {past.some((r) => r.performance_year < 2022) && (
          <details className="mt-4">
            <summary className="cursor-pointer font-semibold text-accent">
              Every year since 2014
            </summary>
            <p className="mt-2 mb-4 max-w-3xl text-footer text-subtle">
              Lines mark where a definition changed. PY2013 is left out because it covers 12 to 21
              months.
            </p>
            <Bars label="Savings rate by performance year" bars={trend(past)} />
          </details>
        )}
      </Section>
    </div>
  );
}
