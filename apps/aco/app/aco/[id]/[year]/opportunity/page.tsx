import { notFound } from "next/navigation";
import { calculatePayment } from "@dwl/mssp-rules";
import { OpportunityTab } from "@/components/opportunity-tab";
import { engineMatches, scenarioBaseline } from "@/lib/baseline";
import type { Closing } from "@/lib/closing";
import { caseMixOf, ED_COST, GROSS_MODELS, models, performanceRows, upsideOf } from "@/lib/data";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "Opportunity",
    "The levers that would raise its savings, what they're worth under the program's rules, and what the work would cost.",
  );

export default async function Opportunity(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const baseline = scenarioBaseline(aco);
  const engine = calculatePayment(baseline.payment);
  return (
    <OpportunityTab
      key={`${aco.aco_id}-${year}`}
      id={aco.aco_id}
      year={year}
      rows={performanceRows(year, aco.aco_id)}
      mine={caseMixOf(aco.aco_id, year)}
      baseline={baseline}
      published={aco.earned_savings_loss}
      matches={engineMatches(aco.earned_savings_loss, engine.netSavings)}
      ended={aco.mid_year_termination}
      listed={upsideOf(aco, year)?.net ?? null}
      ed={ED_COST}
      observed={GROSS_MODELS}
      yearly={models.yearly_change}
      closing={models.gap_closing as unknown as Closing}
    />
  );
}
