import { notFound } from "next/navigation";
import { CareUse } from "@/components/care-use";
import { careContext } from "@/lib/care-data";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "Care use",
    "Hospital, ER, nursing-facility and primary care use, spending by setting, patients and network for",
  );

export default async function CareTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const ctx = careContext(aco.aco_id, year);
  if (!ctx) notFound();
  return <CareUse key={`${aco.aco_id}-${year}`} ctx={ctx} source={aco.source_file} />;
}
