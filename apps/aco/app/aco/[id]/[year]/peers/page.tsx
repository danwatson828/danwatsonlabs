import { notFound } from "next/navigation";
import { Performance } from "@/components/performance";
import { proofs } from "@/lib/case-mix";
import { caseMixOf, performanceRows } from "@/lib/data";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(props, "Peers", "Who it's compared with, and where it stands on every measure.");

export default async function PeersTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  return (
    <Performance
      key={`${aco.aco_id}-${year}`}
      id={aco.aco_id}
      year={year}
      rows={performanceRows(year, aco.aco_id)}
      mine={caseMixOf(aco.aco_id, year)}
      proof={proofs}
      personYears={aco.person_years}
    />
  );
}
