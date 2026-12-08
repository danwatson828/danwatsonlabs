import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { TradeBuilder } from "@/components/trade-builder";
import { booksOf, TEAMS } from "@/lib/league";
import { DRAFT_INPUTS, SEASON_INPUTS } from "@/lib/season-inputs";
import { LEAGUE_YEARS } from "@/lib/player-value";
import { rosterOf } from "@/lib/rosters";

export async function generateMetadata({
  params,
}: PageProps<"/team/[code]/trade">): Promise<Metadata> {
  const { code } = await params;
  const t = TEAMS.find((x) => x.code === code);
  return { title: t ? `${t.name} trade lab · Front Office` : "Team not found" };
}

export default async function TradeTab({ params }: PageProps<"/team/[code]/trade">) {
  const { code } = await params;
  const me = TEAMS.find((x) => x.code === code);
  if (!me) notFound();
  return (
    <Suspense>
      <TradeBuilder
        me={code}
        books={booksOf(code)}
        teams={TEAMS.map((t) => ({
          code: t.code,
          name: t.name,
          payroll: t.payroll,
          roster: rosterOf(t.code)?.standardCount,
        }))}
        years={LEAGUE_YEARS}
        season={SEASON_INPUTS}
        drafts={DRAFT_INPUTS}
      />
    </Suspense>
  );
}
