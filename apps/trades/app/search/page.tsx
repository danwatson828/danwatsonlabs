import type { Metadata } from "next";
import { DataNote } from "@/components/data-note";
import { PageHeader } from "@/components/page-header";
import { TradeSearch } from "@/components/trade-search";
import { tradeTeams } from "@/lib/trade-teams";

export const metadata: Metadata = { title: "Find a deal · Front Office" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const { team } = await searchParams;
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="Find a deal"
        lead="Pick who you're moving. We try the packages the other 29 teams could send back and keep the ones the rules allow. This only checks what's legal, not who wins the deal."
        note={<DataNote />}
      />
      <TradeSearch teams={tradeTeams()} initialTeam={typeof team === "string" ? team : undefined} />
    </div>
  );
}
