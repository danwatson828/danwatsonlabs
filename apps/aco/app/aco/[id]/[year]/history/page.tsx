import { notFound } from "next/navigation";
import { Bars, type Bar } from "@/components/bars";
import { Section } from "@/components/section";
import { Trend, type TrendPoint } from "@/components/trend";
import { history, performanceRows } from "@/lib/data";
import { compactDollars, percent, trackName } from "@/lib/format";
import { choosePeers, DEFAULT_CRITERIA, metricOf, standing } from "@/lib/performance";
import { periodLabel } from "@/lib/series";
import type { AcoYear } from "@/lib/types";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "History",
    "Its savings rate every year it reported, against that year's peers.",
  );

function trend(rows: AcoYear[]): Bar[] {
  return rows
    .filter((r) => typeof r.savings_rate === "number")
    .map((r) => ({
      label: periodLabel(r.period),
      value: r.savings_rate,
      text: percent(r.savings_rate),
      note: [trackName(String(r.track)), compactDollars(r.earned_savings_loss)].join(" · "),
      breakBefore:
        r.period === "2019"
          ? "2019 has two overlapping periods. They are never added together."
          : r.period === "2020"
            ? "2020 and 2021 carry COVID-era adjustments."
            : r.period === "2024"
              ? "The rules for targets and the quality bar changed in 2024."
              : undefined,
    }));
}

export default async function HistoryTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco } = found;
  const past = history(aco.aco_id);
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
  const first = past[0];

  return (
    <>
      <p className="max-w-3xl text-lead">
        {past.length === 1
          ? `This is its only year in the program's results so far.`
          : `It has results for ${past.length} periods, starting in ${first ? periodLabel(first.period) : "–"}.`}
      </p>
      <Section
        title="Savings rate against that year's peers"
        intro="The dot is this ACO. The grey bar covers the middle half of its peers that year, the tick is their median, and the thin line runs from the 10th to the 90th percentile. Peers have a similar contract and size. The rules for targets changed in 2024, so compare its rank across that line, not the rate."
        source="CMS results files, PY2022–25 (Sav_rate, EarnSaveLoss), matched on ACO ID."
      >
        <Trend points={points} />
      </Section>
      {past.some((r) => r.performance_year < 2022) && (
        <Section
          title="Every year since it joined"
          intro="Lines mark where a rule or definition changed. 2013 is left out because it covered 12 to 21 months."
          source="CMS results files, PY2014–25 (Sav_rate, EarnSaveLoss), matched on ACO ID."
        >
          <Bars label="Savings rate by performance year" bars={trend(past)} />
        </Section>
      )}
    </>
  );
}
