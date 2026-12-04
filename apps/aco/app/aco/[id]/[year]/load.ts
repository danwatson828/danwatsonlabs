import { cache } from "react";
import { findAco, history } from "@/lib/data";
import { YEARS, type AcoYear, type Year } from "@/lib/types";

export type AcoParams = { params: Promise<{ id: string; year: string }> };

const find = cache((id: string, raw: string): { aco: AcoYear; year: Year } | null => {
  const year = YEARS.find((y) => String(y) === raw);
  const aco = year && findAco(id, year);
  return aco ? { aco, year } : null;
});

/** The ACO and year a profile screen is for, or null. Shared by the layout and every tab. */
export async function load({ params }: AcoParams) {
  const { id, year } = await params;
  return find(id, year);
}

/** The app's years this ACO reported, newest first. */
export const yearsOf = (id: string): Year[] =>
  YEARS.filter((y) => history(id).some((r) => r.performance_year === y));

/** "PBACO Holding, LLC, 2025: Quality", so every tab has its own title. */
export async function tabMetadata(props: AcoParams, tab: string, about: string) {
  const found = await load(props);
  if (!found) return { title: "ACO not found" };
  return {
    title: `${found.aco.aco_name}, ${found.year}: ${tab}`,
    description: `${about} ${found.aco.aco_name}, performance year ${found.year}, from CMS public data.`,
  };
}
