import type { Metadata } from "next";
import Link from "next/link";
import { LEAGUE_2026_27 as L, taxBill, readable } from "@dwl/cba-rules";
import { PageHeader } from "@/components/page-header";
import { capStatus } from "@/lib/cap-status";
import { money } from "@/lib/format";
import { fullName, teamByCode } from "@/lib/nba-teams";
import { TEAMS } from "@/lib/league";
import { CONTRACT_YEARS_SOURCE as SOURCE } from "@/lib/player-value";
import { repeaterNow, TAX_SOURCE } from "@/lib/tax-history";

export const metadata: Metadata = { title: "Cap sheets · Front Office" };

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
  const rows = TEAMS.map((s) => ({
    ...s,
    team: teamByCode(s.code)!,
    status: capStatus(s.position),
    tax: taxBill({ taxSalary: s.payroll, repeater: repeaterNow(s.code) }, L),
  })).sort((a, b) => b.payroll - a.payroll);
  const taxpayers = rows.filter((r) => r.tax.amount > 0);
  const overSecond = rows.filter((r) => r.position.overSecondApron > 0).length;

  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <PageHeader
        title="Cap sheets"
        lead={`${taxpayers.length} teams are over the tax line and ${overSecond} are over the second apron. If the season ended today, they'd owe ${money(taxpayers.reduce((a, r) => a + r.tax.amount, 0))} in tax between them.`}
        note={
          <>
            2026-27 salaries as of {readable(SOURCE.asOf)}, including money still owed to players a
            team has let go. From{" "}
            <a href={SOURCE.url} className="underline">
              {SOURCE.name}
            </a>
            . Repeaters, teams that paid the tax in three of the last four seasons, pay higher
            rates. That history is from{" "}
            <a href={TAX_SOURCE.url} className="underline">
              {TAX_SOURCE.name}
            </a>
            . The final bill is set at the end of the regular season.
          </>
        }
      />

      <p className="text-footer text-muted-foreground">
        Lines, left to right: {LINES.map((l) => `${l.label} ${money(l.value)}`).join(" · ")}
      </p>

      <ol className="panel divide-y">
        {rows.map((r) => (
          <li key={r.code}>
            <Link
              href={`/team/${r.code}`}
              className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 px-3 py-2.5 hover:bg-slot md:grid-cols-[14rem_6rem_1fr_9rem]"
            >
              <span className="flex flex-col">
                <span className="font-semibold text-ink">{fullName(r.team)}</span>
                <span
                  className={`text-footer ${r.status.tight ? "text-low" : "text-muted-foreground"}`}
                >
                  {r.status.label}
                </span>
              </span>
              <span className="text-right tabular-nums text-ink">{money(r.payroll)}</span>
              <span
                aria-hidden
                className="relative col-span-2 h-2 rounded-full bg-muted md:col-span-1"
              >
                <span
                  className={`absolute inset-y-0 left-0 rounded-full ${r.position.overTax > 0 ? "bg-low" : "bg-accent"}`}
                  style={{ width: pct(r.payroll) }}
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
                {r.tax.amount > 0
                  ? `Tax bill ${money(r.tax.amount)}${repeaterNow(r.code) ? ", repeater" : ""}`
                  : "No tax"}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
