import type { Metadata } from "next";
import { TradeSearch } from "@/components/trade-search";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Trade search · NBA Front Office Hub" };

export default function SearchPage() {
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        kicker="Trade finder"
        title="Find a deal"
        lead="Pick who you're moving. We try every package the other teams could send back and keep only the ones the rules allow. Legality only; who wins the deal comes later."
        note="Example teams: made up to show the rules. The rules and dollar lines are the real 2026-27 ones."
      />
      <TradeSearch />
    </div>
  );
}
