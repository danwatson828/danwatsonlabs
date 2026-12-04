import { notFound } from "next/navigation";
import { History } from "@/components/fact";
import { PercentileStrip } from "@/components/percentile-strip";
import { Section } from "@/components/section";
import { Term } from "@/components/term";
import { Tip } from "@/components/tip";
import { qualityOf } from "@/lib/data";
import { count } from "@/lib/format";
import { ordinal } from "@/lib/performance";
import { YEARS } from "@/lib/types";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "Quality",
    "Its quality measures, each ranked against every ACO that reported it the same way.",
  );

export default async function QualityTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const measures = qualityOf(aco.aco_id, year).sort(
    (a, b) => (b.percentile ?? -1) - (a.percentile ?? -1),
  );
  // The same measure in the app's other years, for the history behind each rate.
  const past = YEARS.filter((y) => y <= year)
    .reverse()
    .map((y) => ({ year: y, rows: qualityOf(aco.aco_id, y) }));
  const standard = aco.met_quality_standard
    ? "It met the quality standard, so quality didn't hold back its payment."
    : aco.met_alternative_standard
      ? "It missed the main quality standard but met the alternative one, so its share of savings was scaled down by its score."
      : "It met neither quality standard, so it couldn't share in savings.";

  return (
    <>
      <p className="max-w-3xl text-lead">
        Its <Term k="qualityScore">quality score</Term> was {aco.quality_score.toFixed(1)} out of
        100. {standard}
      </p>
      <Section
        title="Each measure, against every ACO that reported it"
        intro="Best first. Each is ranked only against ACOs that reported it the same way, because different reporting methods give different rates. Hover a rate to see its other years."
        source={`CMS ${aco.source_file}, PY${year} (CAHPS, Measure and QualityID fields).`}
      >
        {measures.length === 0 ? (
          <p>CMS published no individual measures for this ACO this year.</p>
        ) : (
          <div className="relative">
            <table className="w-full text-sm tabular-nums md:min-w-[46rem]">
              <thead>
                <tr className="border-b text-right text-footer text-muted-foreground">
                  <th scope="col" className="py-2 text-left">
                    Measure
                  </th>
                  <th scope="col">This ACO</th>
                  <th scope="col">Typical</th>
                  <th scope="col" className="hidden md:table-cell">
                    Best tenth
                  </th>
                  <th scope="col" className="hidden md:table-cell">
                    ACOs reporting
                  </th>
                  <th scope="col" className="pl-3 md:w-72 md:pl-8 md:text-left">
                    <Term k="percentile">Percentile</Term>
                  </th>
                </tr>
              </thead>
              <tbody>
                {measures.map((m) => {
                  const points = past.map(({ year: y, rows }) => {
                    const r = rows.find((x) => x.column === m.column);
                    return {
                      period: String(y),
                      label: String(y),
                      value: r?.value ?? null,
                      typical: r?.median ?? null,
                    };
                  });
                  const known = points.filter((p) => p.value !== null).length;
                  return (
                    <tr key={m.column} className="border-b text-right">
                      <th scope="row" className="py-3 text-left font-medium text-ink">
                        {m.name}
                        <span className="block text-footer font-normal text-subtle">
                          {[m.collection, m.lowerIsBetter && "lower is better"]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </th>
                      <td className="font-medium text-ink">
                        {known > 1 ? (
                          <Tip
                            wide
                            content={
                              <History
                                title={m.name}
                                points={points}
                                current={String(year)}
                                format={(n) => n.toFixed(1)}
                                better={m.lowerIsBetter ? "lower" : "higher"}
                                typicalLabel="median ACO"
                              />
                            }
                          >
                            {m.value.toFixed(1)}
                          </Tip>
                        ) : (
                          m.value.toFixed(1)
                        )}
                      </td>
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
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 max-w-3xl text-footer text-subtle">
              Rates are percentages or patient-survey scores out of 100, except unplanned
              admissions, which is the risk-adjusted rate CMS reports. CMS says that rate may not
              represent Track E and ENHANCED ACOs as a whole from PY2024. One measure only changes
              what an ACO is paid if it moves the total score across a quality standard, or the
              alternative standard is in use.
            </p>
          </div>
        )}
      </Section>
    </>
  );
}
