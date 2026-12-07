import Link from "next/link";
import { CapBar } from "@/components/cap-bar";
import { PlayerName } from "@/components/player-name";
import { CapChip, m1, Panel } from "@/components/ui";
import type { TeamView } from "@/lib/team-view";
import { LEAGUE_YEARS } from "@/lib/player-value";
import { Th } from "@/components/tip";

/** Main column plus a right rail that stays in view. Stacks on smaller screens. */
export function Workspace({
  rail,
  children,
}: {
  rail: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-3 md:p-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
      <aside className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-12 xl:self-start">
        {rail}
      </aside>
    </div>
  );
}

/** The team's cap picture at a glance, on every team tab. */
export function TeamRail({ v }: { v: TeamView }) {
  const now = v.outlook[0]!;
  return (
    <>
      <Panel
        title="Cap position"
        action={<CapChip position={now.position} />}
        bodyClass="flex flex-col gap-3 p-3"
      >
        <CapBar payroll={now.teamSalary} lines={LEAGUE_YEARS[0]!} />
        <LineGaps payroll={now.teamSalary} />
      </Panel>
      <Panel
        title="Committed by season"
        action={
          <Link
            href={`/team/${v.summary.code}/cap`}
            className="text-footer font-semibold text-ink underline"
          >
            Cap sheet
          </Link>
        }
      >
        <table className="dt">
          <thead>
            <tr>
              <Th tip="Salary Cap Year; later seasons use projected lines.">Season</Th>
              <Th num tip="Salary on the books that season, options counted as picked up.">
                Payroll
              </Th>
              <Th tip="Where that payroll sits against the cap, tax and aprons.">Where</Th>
            </tr>
          </thead>
          <tbody>
            {v.outlook.map((o, i) => (
              <tr key={o.season}>
                <td className="whitespace-nowrap">
                  {o.season}
                  {o.projected && <span className="text-muted-foreground">*</span>}
                </td>
                <td
                  className="num"
                  title={
                    v.options[i] ? `${m1(v.options[i]!)} in options or non-guaranteed` : undefined
                  }
                >
                  {m1(o.teamSalary)}
                </td>
                <td className="whitespace-nowrap">
                  <CapChip position={o.position} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-3 py-2 text-footer text-muted-foreground">
          * Lines projected. Options counted as picked up; no cap holds.
        </p>
      </Panel>
      {v.expiring.length > 0 && (
        <Panel title={`Expiring after ${now.season}`}>
          <ul className="divide-y">
            {v.expiring.slice(0, 6).map((c) => (
              <li
                key={c.key}
                className="flex items-baseline justify-between gap-3 px-3 py-1.5 text-link"
              >
                <PlayerName card={c} />
                <span className="tabular-nums text-muted-foreground">
                  {m1(c.salary)}
                  {c.freeAgency && ` · ${c.freeAgency.type}`}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

export function LineGaps({ payroll, after }: { payroll: number; after?: number }) {
  const y = LEAGUE_YEARS[0]!;
  const lines = [
    ["Cap", y.salaryCap],
    ["Tax", y.taxLevel],
    ["1st apron", y.firstApron],
    ["2nd apron", y.secondApron],
  ] as const;
  const at = after ?? payroll;
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-footer">
      {lines.map(([k, v]) => {
        const gap = v - at;
        return (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">
              {k} {m1(v)}
            </dt>
            <dd className={`text-right tabular-nums ${gap < 0 ? "text-low" : "text-ink"}`}>
              {m1(Math.abs(gap))} {gap < 0 ? "over" : "under"}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
