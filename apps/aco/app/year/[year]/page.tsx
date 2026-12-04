import { notFound } from "next/navigation";
import { OverviewPage } from "@/components/overview-page";
import { YEARS } from "@/lib/types";

export const generateStaticParams = () => YEARS.map((y) => ({ year: String(y) }));

export default async function YearPage({ params }: { params: Promise<{ year: string }> }) {
  const { year: raw } = await params;
  const year = YEARS.find((y) => String(y) === raw);
  if (!year) notFound();
  return <OverviewPage year={year} />;
}
