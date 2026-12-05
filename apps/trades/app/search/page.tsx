import type { Metadata } from "next";
import { DataNote } from "@/components/data-note";
import { PageHeader } from "@/components/page-header";
import { TradeSearch } from "@/components/trade-search";
import { tradeTeams } from "@/lib/rosters";

export const metadata: Metadata = { title: "Find a deal · NBA Front Office Hub" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const { team } = await searchParams;
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="Find a deal"
        lead="Pick who you're moving. We try every package the other 29 teams could send back and keep only the ones the rules allow. Legality only; who wins the deal comes later."
        note={<DataNote />}
      />
      <TradeSearch teams={tradeTeams()} initialTeam={typeof team === "string" ? team : undefined} />
    </div>
  );
}
