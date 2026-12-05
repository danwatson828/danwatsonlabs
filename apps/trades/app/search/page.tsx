import type { Metadata } from "next";
import { TradeSearch } from "@/components/trade-search";

export const metadata: Metadata = { title: "Trade search · NBA Front Office Hub" };

export default function SearchPage() {
  return (
    <div className="page-container flex flex-col gap-8 py-10 md:py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="font-serif text-title text-ink">Who could take him?</h1>
        <p className="text-lead">
          Pick the players you want to move. We try every package the other teams could send back
          and keep the ones the rules allow, using today&apos;s date.
        </p>
        <p className="text-footer text-muted-foreground">
          Example data: the teams and players are made up. Rules and dollar figures are the real
          2026-27 ones. The search checks legality only; who wins the trade comes later.
        </p>
      </header>
      <TradeSearch />
    </div>
  );
}
