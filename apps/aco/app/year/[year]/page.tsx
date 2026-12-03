import { notFound } from "next/navigation";
import { ListPage } from "@/components/list-page";
import { YEARS } from "@/lib/types";

export const generateStaticParams = () => YEARS.map((y) => ({ year: String(y) }));

export default async function YearPage({ params }: { params: Promise<{ year: string }> }) {
  const { year: raw } = await params;
  const year = YEARS.find((y) => String(y) === raw);
  if (!year) notFound();
  return <ListPage year={year} />;
}
