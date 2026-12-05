import { TradeChecker } from "@/components/trade-checker";

export default function Home() {
  return (
    <div className="page-container flex flex-col gap-8 py-10 md:py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="font-serif text-title text-ink">Will this trade work?</h1>
        <p className="text-lead">
          Pick two teams and the players each one sends. Each team gets a verdict in plain words,
          with the rule from the NBA&apos;s 2023 labor deal behind it.
        </p>
        <p className="text-footer text-muted-foreground">
          Example data: the teams and players are made up. Rules and dollar figures are the real
          2026-27 ones.
        </p>
      </header>
      <TradeChecker />
    </div>
  );
}
