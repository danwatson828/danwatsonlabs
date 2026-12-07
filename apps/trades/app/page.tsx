import { CapBar } from "@/components/cap-bar";
import { TeamTable, type TeamRowView } from "@/components/team-table";
import { m1, Panel } from "@/components/ui";
import { TEAMS } from "@/lib/league";
import { LEAGUE_YEARS } from "@/lib/player-value";
import { ROTATION_RANK } from "@/lib/team-view";
import Link from "next/link";
import { capStatus } from "@/lib/cap-status";

export default function Home() {
  const y = LEAGUE_YEARS[0]!;
  const rows: TeamRowView[] = TEAMS.map((t) => ({
    ...t,
    rotationRank: ROTATION_RANK.get(t.code)!.rank,
    overTax: t.payroll - y.taxLevel,
  }));
  const count = (pred: (t: TeamRowView) => boolean) => rows.filter(pred).length;
  const buckets = [
    { label: "Over 2nd apron", n: count((t) => t.payroll > y.secondApron) },
    {
      label: "Over 1st apron",
      n: count((t) => t.payroll > y.firstApron && t.payroll <= y.secondApron),
    },
    { label: "Over the tax", n: count((t) => t.payroll > y.taxLevel && t.payroll <= y.firstApron) },
    { label: "Over the cap", n: count((t) => t.payroll > y.salaryCap && t.payroll <= y.taxLevel) },
    { label: "Cap room", n: count((t) => t.payroll <= y.salaryCap) },
  ];
  const roomy = rows
    .filter((t) => !capStatus(t.position).tight)
    .toSorted((a, b) => a.payroll - b.payroll)
    .slice(0, 5);

  return (
    <div className="grid gap-4 p-4 md:p-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <h1 className="text-title font-semibold tracking-tight text-ink">League, {y.season}</h1>
        <TeamTable teams={rows} />
      </div>
      <aside className="flex flex-col gap-4 xl:sticky xl:top-14 xl:self-start">
        <Panel title="Where teams sit" bodyClass="flex flex-col gap-2 p-3">
          {buckets.map((b) => (
            <div key={b.label} className="flex items-center gap-2 text-link">
              <span className="w-28 shrink-0 text-muted-foreground">{b.label}</span>
              <span
                className="h-2 rounded-sm bg-ink/60"
                style={{ width: `${(b.n / 30) * 100}%` }}
              />
              <span className="tabular-nums text-ink">{b.n}</span>
            </div>
          ))}
        </Panel>
        <Panel title="Most room to absorb salary">
          <ul className="divide-y">
            {roomy.map((t) => (
              <li key={t.code} className="flex flex-col gap-1 px-3 py-2">
                <span className="flex justify-between text-link">
                  <Link href={`/team/${t.code}`} className="font-semibold text-ink hover:underline">
                    {t.name}
                  </Link>
                  <span className="tabular-nums text-muted-foreground">
                    {m1(y.taxLevel - t.payroll)} to tax
                  </span>
                </span>
                <CapBar payroll={t.payroll} lines={y} compact />
              </li>
            ))}
          </ul>
        </Panel>
      </aside>
    </div>
  );
}
