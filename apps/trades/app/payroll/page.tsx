import type { Metadata } from "next";
import Link from "next/link";
import { LEAGUE_2026_27 as L, taxBill } from "@dwl/cba-rules";
import { PageHeader } from "@/components/page-header";
import { capStatus } from "@/lib/cap-status";
import { money } from "@/lib/format";
import { fullName, teamByCode } from "@/lib/nba-teams";
import { CONTRACTS_SOURCE, leagueSummary } from "@/lib/rosters";

export const metadata: Metadata = { title: "Cap sheets · NBA Front Office Hub" };

const LINES = [
  { label: "Cap", value: L.salaryCap },
  { label: "Tax", value: L.taxLevel },
  { label: "1st apron", value: L.firstApron },
  { label: "2nd apron", value: L.secondApron },
];
const SCALE_MIN = 110_000_000;
const SCALE_MAX = 235_000_000;
const pct = (n: number) =>
  `${Math.min(100, Math.max(0, ((n - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100))}%`;

export default function PayrollPage() {
  const rows = leagueSummary()
    .map((s) => ({
      ...s,
      team: teamByCode(s.code)!,
      status: capStatus(s.position),
      tax: taxBill({ taxSalary: s.salaryTotal }, L),
    }))
    .sort((a, b) => b.salaryTotal - a.salaryTotal);
  const taxpayers = rows.filter((r) => r.tax.amount > 0);
  const overSecond = rows.filter((r) => r.position.overSecondApron > 0).length;

  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="Cap sheets"
        lead={`${taxpayers.length} teams are over the tax line and ${overSecond} are over the second apron. Together they'd owe ${money(taxpayers.reduce((a, r) => a + r.tax.amount, 0))} in tax if the season ended today.`}
        note={
          <>
            Rostered 2026-27 salaries as of {CONTRACTS_SOURCE.asOf} (source:{" "}
            <a href={CONTRACTS_SOURCE.url} className="underline">
              {CONTRACTS_SOURCE.name}
            </a>
            ). No dead money or cap holds, so a team&apos;s real number can be higher. Tax assumes
            no team is a repeater; the bill is fixed only at the end of the regular season.
          </>
        }
      />

      <p className="text-footer text-muted-foreground">
        Lines, left to right: {LINES.map((l) => `${l.label} ${money(l.value)}`).join(" · ")}
      </p>

      <ol className="flex flex-col divide-y border-y">
        {rows.map((r) => (
          <li key={r.code}>
            <Link
              href={`/team/${r.code}`}
              className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 py-3 hover:bg-slot md:grid-cols-[14rem_6rem_1fr_9rem]"
            >
              <span className="flex flex-col">
                <span className="font-semibold text-ink">{fullName(r.team)}</span>
                <span
                  className={`text-footer ${r.status.tight ? "text-low" : "text-muted-foreground"}`}
                >
                  {r.status.label}
                </span>
              </span>
              <span className="text-right tabular-nums text-ink">{money(r.salaryTotal)}</span>
              <span
                aria-hidden
                className="relative col-span-2 h-2 rounded-full bg-muted md:col-span-1"
              >
                <span
                  className={`absolute inset-y-0 left-0 rounded-full ${r.position.overTax > 0 ? "bg-low" : "bg-accent"}`}
                  style={{ width: pct(r.salaryTotal) }}
                />
                {LINES.map((l) => (
                  <span
                    key={l.label}
                    className="absolute -inset-y-1 border-l border-ink"
                    style={{ left: pct(l.value) }}
                  />
                ))}
              </span>
              <span className="col-span-2 text-footer text-muted-foreground md:col-span-1 md:text-right">
                {r.tax.amount > 0 ? `Tax bill ${money(r.tax.amount)}` : "No tax"}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
