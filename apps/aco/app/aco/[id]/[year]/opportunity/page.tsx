import { notFound } from "next/navigation";
import { calculatePayment, riskRule } from "@dwl/mssp-rules";
import { OpportunityTab } from "@/components/opportunity-tab";
import { engineMatches, scenarioBaseline } from "@/lib/baseline";
import type { Closing } from "@/lib/closing";
import {
  caseMixOf,
  ED_COST,
  GROSS_MODELS,
  marketOf,
  models,
  performanceRows,
  upsideOf,
} from "@/lib/data";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "Opportunity",
    "The levers that would raise its savings, what they're worth under the program's rules, and what the work would cost.",
  );

/** Part 2's expected rates, under the Opportunity tab's metric names. */
function marketTargets(e: ReturnType<typeof marketOf>["expected"]) {
  const out: Partial<Record<"admissions" | "snf_discharges" | "snf_length_of_stay", number>> = {};
  if (e.admissions !== undefined) out.admissions = e.admissions;
  if (e.snf_discharges !== undefined) out.snf_discharges = e.snf_discharges;
  if (e.snf_length_of_stay !== undefined) out.snf_length_of_stay = e.snf_length_of_stay;
  return out;
}

export default async function Opportunity(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const baseline = scenarioBaseline(aco);
  const engine = calculatePayment(baseline.payment);
  const riskWhy = !riskRule(aco.current_start_date)
    ? "Its agreement began before July 2019, under a risk method this tool doesn't model."
    : year < 2024
      ? "CMS first published the weights that combine enrollment types for PY2024, so the dollar effect of coding can't be worked out exactly for earlier years. Pick 2024 or 2025 above."
      : "CMS suppressed some of this ACO's risk scores or weights, so its cap can't be worked out.";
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
      riskWhy={riskWhy}
      market={marketTargets(marketOf(aco.aco_id, year).expected)}
    />
  );
}
