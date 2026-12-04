import { notFound } from "next/navigation";
import { Performance } from "@/components/performance";
import type { Closing } from "@/lib/closing";
import { engineMatches, scenarioBaseline } from "@/lib/baseline";
import { calculatePayment } from "@dwl/mssp-rules";
import { proofs } from "@/lib/case-mix";
import { caseMixOf, ED_COST, GROSS_MODELS, models, performanceRows, upsideOf } from "@/lib/data";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "Peers and upside",
    "Where it stands against similar ACOs, and what catching up would be worth.",
  );

export default async function PeersTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const baseline = scenarioBaseline(aco);
  const engine = calculatePayment(baseline.payment);
  return (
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
        matches: engineMatches(aco.earned_savings_loss, engine.netSavings),
        ended: aco.mid_year_termination,
        listed: upsideOf(aco, year)?.net ?? null,
        ed: ED_COST,
        observed: GROSS_MODELS,
        yearly: models.yearly_change,
        closing: models.gap_closing as unknown as Closing,
      }}
    />
  );
}
