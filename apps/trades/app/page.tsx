import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { capStatus } from "@/lib/cap-status";
import { money } from "@/lib/format";
import { NBA_TEAMS } from "@/lib/nba-teams";
import { CONTRACTS_SOURCE, leagueSummary } from "@/lib/rosters";

const DIVISIONS = {
  East: ["Atlantic", "Central", "Southeast"],
  West: ["Northwest", "Pacific", "Southwest"],
} as const;

export default function Home() {
  const summary = new Map(leagueSummary().map((s) => [s.code, s]));
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="Pick a team"
        lead="Start from your team: its roster, its cap sheet, and what it can do next. Or open any other team to see what they could take on."
        note={
          <>
            Payroll here is the 2026-27 salaries of players on the roster, as of{" "}
            {CONTRACTS_SOURCE.asOf}. It leaves out dead money and cap holds. Source:{" "}
            <a href={CONTRACTS_SOURCE.url} className="underline">
              {CONTRACTS_SOURCE.name}
            </a>
            .
          </>
        }
      />
      <div className="grid gap-10 lg:grid-cols-2">
        {(Object.keys(DIVISIONS) as (keyof typeof DIVISIONS)[]).map((conf) => (
          <section key={conf} className="flex flex-col gap-6">
            <h2 className="text-heading text-ink">{conf}ern Conference</h2>
            {DIVISIONS[conf].map((div) => (
              <div key={div} className="flex flex-col gap-2">
                <h3 className="text-footer font-semibold text-muted-foreground">{div}</h3>
                <ul className="flex flex-col divide-y rounded-lg border bg-background">
                  {NBA_TEAMS.filter((t) => t.division === div).map((t) => {
                    const s = summary.get(t.code);
                    const status = s ? capStatus(s.position) : undefined;
                    return (
                      <li key={t.code}>
                        <Link
                          href={`/team/${t.code}`}
                          className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slot"
                        >
                          <span className="flex flex-col">
                            <span className="font-semibold text-ink">
                              {t.city} {t.name}
                            </span>
                            {status && (
                              <span
                                className={`text-footer ${status.tight ? "text-low" : "text-muted-foreground"}`}
                              >
                                {status.label}
                              </span>
                            )}
                          </span>
                          {s && (
                            <span className="tabular-nums text-ink">{money(s.salaryTotal)}</span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
