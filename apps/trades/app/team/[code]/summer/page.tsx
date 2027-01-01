import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SummerPlanner } from "@/components/summer-planner";
import { TEAMS } from "@/lib/league";
import { CONTRACT_YEARS_SOURCE } from "@/lib/player-value";
import { summerOf } from "@/lib/summer";

const teamOf = (code: string) => TEAMS.find((t) => t.code === code);

export async function generateMetadata({
  params,
}: PageProps<"/team/[code]/summer">): Promise<Metadata> {
  const t = teamOf((await params).code);
  return { title: t ? `${t.name} summer plan · Front Office` : "Team not found" };
}

export default async function SummerTab({ params }: PageProps<"/team/[code]/summer">) {
  const t = teamOf((await params).code);
  if (!t) notFound();
  return (
    <Suspense>
      <SummerPlanner data={summerOf(t.code)} asOf={CONTRACT_YEARS_SOURCE.asOf} />
    </Suspense>
  );
}
