import { TradeChecker } from "@/components/trade-checker";
import { PageHeader } from "@/components/page-header";

export default function Home() {
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        kicker="Trade desk"
        title="Run the trade"
        lead="Pick two teams and who each one sends. Each side gets a ruling, with the CBA rule behind it."
        note="Example teams: made up to show the rules. The rules and dollar lines are the real 2026-27 ones."
      />
      <TradeChecker />
    </div>
  );
}
