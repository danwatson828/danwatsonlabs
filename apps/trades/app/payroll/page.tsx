import type { Metadata } from "next";
import Link from "next/link";
import { capPosition, LEAGUE_2026_27 as L, taxBill } from "@dwl/cba-rules";
import { EXAMPLE_TEAMS, type ExampleTeam } from "@/lib/example-league";
import { money } from "@/lib/format";

export const metadata: Metadata = { title: "Payroll · NBA Front Office Hub" };

const LINES = [
  { label: "Cap", value: L.salaryCap },
  { label: "Tax", value: L.taxLevel },
  { label: "1st apron", value: L.firstApron },
  { label: "2nd apron", value: L.secondApron },
];
const SCALE_MIN = 130_000_000;
const SCALE_MAX = 235_000_000;
const pct = (n: number) =>
  `${Math.min(100, Math.max(0, ((n - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100))}%`;

export default function PayrollPage() {
  return (
    <div className="page-container flex flex-col gap-8 py-10 md:py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="font-serif text-title text-ink">Where each team stands</h1>
        <p className="text-lead">
          Each team&apos;s payroll against the 2026-27 cap, tax line and aprons, and what the tax
          would cost if the season ended today.
        </p>
        <p className="text-footer text-muted-foreground">
          Example data: the teams and players are made up. The lines and tax rates are the real
          2026-27 ones.
        </p>
      </header>
      <div className="flex flex-col gap-6">
        {EXAMPLE_TEAMS.map((t) => (
          <TeamPayroll key={t.code} team={t} />
        ))}
      </div>
    </div>
  );
}

function TeamPayroll({ team }: { team: ExampleTeam }) {
  const pos = capPosition({ teamSalary: team.teamSalary }, L);
  const tax = taxBill({ taxSalary: team.teamSalary }, L);
  const listed = team.players.reduce((a, p) => a + p.salary, 0);
  return (
    <section className="flex flex-col gap-4 rounded-lg border p-4 md:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-heading font-semibold text-ink">{team.name}</h2>
        <span className="text-stat tabular-nums text-ink">{money(team.teamSalary)}</span>
      </div>
      <p className="text-lead text-ink">{pos.headline}</p>

      <div aria-hidden className="relative my-2 h-3 rounded-full bg-muted">
        <div
          className={`h-3 rounded-full ${pos.overTax > 0 ? "bg-low" : "bg-accent"}`}
          style={{ width: pct(team.teamSalary) }}
        />
        {LINES.map((l) => (
          <div
            key={l.label}
            className="absolute -top-1 h-5 border-l-2 border-ink"
            style={{ left: pct(l.value) }}
          />
        ))}
      </div>
      <p className="text-footer text-muted-foreground">
        Lines, left to right: {LINES.map((l) => `${l.label} ${money(l.value)}`).join(" · ")}
      </p>

      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Fact
          label="Tax bill if it ended today"
          value={tax.amount > 0 ? money(tax.amount) : "None"}
        />
        <Fact
          label={pos.overFirstApron > 0 ? "Over 1st apron by" : "Room under 1st apron"}
          value={money(pos.overFirstApron || pos.underFirstApron)}
        />
        <Fact
          label={pos.overSecondApron > 0 ? "Over 2nd apron by" : "Room under 2nd apron"}
          value={money(pos.overSecondApron || pos.underSecondApron)}
        />
        <Fact label="Roster" value={`${team.rosterSize} players`} />
      </dl>
      {tax.amount > 0 && (
        <p className="text-footer text-muted-foreground">
          {tax.explanation} CBA: {tax.rules.join(" · ")}
        </p>
      )}

      <Link
        href={`/sign?team=${team.code}`}
        className="self-start text-link text-accent underline-offset-4 hover:underline"
      >
        Can they sign someone? →
      </Link>

      <details className="text-blurb">
        <summary className="cursor-pointer text-link text-muted-foreground">
          Players on the trade block
        </summary>
        <ul className="mt-2 flex flex-col divide-y">
          {team.players.map((p) => (
            <li key={p.name} className="flex justify-between gap-3 py-2">
              <span>
                {p.name} <span className="text-muted-foreground">{p.position}</span>
              </span>
              <span className="tabular-nums">{money(p.salary)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-3 py-2 text-muted-foreground">
            <span>Rest of the roster</span>
            <span className="tabular-nums">{money(team.teamSalary - listed)}</span>
          </li>
        </ul>
      </details>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-footer text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
