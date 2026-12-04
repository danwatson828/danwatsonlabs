import { notFound } from "next/navigation";
import { DirectoryPage } from "@/components/directory-page";
import { YEARS } from "@/lib/types";

export const generateStaticParams = () => YEARS.map((y) => ({ year: String(y) }));

export async function generateMetadata({ params }: { params: Promise<{ year: string }> }) {
  return { title: `All ACOs, ${(await params).year}` };
}

export default async function AcosYear({ params }: { params: Promise<{ year: string }> }) {
  const { year: raw } = await params;
  const year = YEARS.find((y) => String(y) === raw);
  if (!year) notFound();
  return <DirectoryPage year={year} />;
}
