import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { TradeChecker } from "@/components/trade-checker";
import { DataNote } from "@/components/data-note";
import { tradeTeams } from "@/lib/trade-teams";

export const metadata: Metadata = { title: "Check a trade · Front Office" };

export default async function TradePage({ searchParams }: PageProps<"/trade">) {
  const { team } = await searchParams;
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="Check a trade"
        lead="Pick two teams and who each one sends. We'll tell you whether the league would allow it, and which rule decides it."
        note={<DataNote />}
      />
      <TradeChecker
        teams={tradeTeams()}
        initialTeam={typeof team === "string" ? team : undefined}
      />
    </div>
  );
}
