import { notFound } from "next/navigation";
import { Sources } from "@/components/sources";
import { sourcesContext } from "@/lib/sources-data";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "Benchmark & risk",
    "Where the savings came from (its own past, its adjustment, its risk scores), and its target and risk against other ACOs, for",
  );

export default async function BenchmarkTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const ctx = sourcesContext(aco.aco_id, year);
  if (!ctx) notFound();
  return (
    <Sources
      key={`${aco.aco_id}-${year}`}
      ctx={ctx}
      source={aco.source_file}
      insightsHref={`/savings?year=${year}`}
    />
  );
}
