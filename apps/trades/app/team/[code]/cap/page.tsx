import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CapBar } from "@/components/cap-bar";
import { ContractCalendar } from "@/components/contract-calendar";
import { TaxCalculator } from "@/components/tax-calculator";
import { Th, Tip } from "@/components/tip";
import { TODAY } from "@/lib/timing";
import { PlayerName } from "@/components/player-name";
import { Workspace } from "@/components/team-rail";
import { CapChip, m1, Panel, SeasonTag } from "@/components/ui";
import { CONTRACT_YEARS_SOURCE, CAP_GROWTH, LEAGUE_YEARS } from "@/lib/player-value";
import { SEASONS } from "@/lib/league";
import { teamView, type LineView } from "@/lib/team-view";

export async function generateMetadata({
  params,
}: PageProps<"/team/[code]/cap">): Promise<Metadata> {
  const v = teamView((await params).code);
  return { title: v ? `${v.summary.name} cap & tax · Front Office` : "Team not found" };
}

export default async function CapTab({ params }: PageProps<"/team/[code]/cap">) {
  const v = teamView((await params).code);
  if (!v) notFound();
  const over = v.lines.filter((l) => l.over > 0);
  const now = v.outlook[0]!;

  return (
    <Workspace
      rail={
        <>
          <TaxCalculator payroll={now.teamSalary} league={LEAGUE_YEARS[0]!} />
          <Panel title="Where it sits" action={<CapChip position={now.position} />} bodyClass="p-3">
            <CapBar payroll={now.teamSalary} lines={LEAGUE_YEARS[0]!} />
          </Panel>
          {over.length ? (
            over.map((l) => <LinePanel key={l.line} l={l} />)
          ) : (
            <Panel title="Ways to change cap status" bodyClass="p-3 text-link">
              {m1(LEAGUE_YEARS[0]!.taxLevel - now.teamSalary)} under the tax. Nothing has to move;
              that gap is what a trade can add without a tax bill.
            </Panel>
          )}
        </>
      }
    >
      <ContractCalendar cards={v.cards} today={TODAY} />
      <Panel title="Cap sheet" bodyClass="overflow-x-auto">
        <table className="dt min-w-[44rem]">
          <thead>
            <tr>
              <th className="sticky left-0 bg-panel">Player</th>
              {SEASONS.map((s, i) => (
                <th key={s} className="num">
                  {s}
                  {LEAGUE_YEARS[i]!.projected && "*"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {v.cards.map((c) => (
              <tr key={c.key}>
                <td className="sticky left-0 max-w-[12rem] truncate bg-panel">
                  <PlayerName
                    card={c}
                    className={c.dead ? "font-normal text-muted-foreground" : ""}
                  />
                  {c.dead && <span className="ml-1 text-footer text-muted-foreground">dead</span>}
                </td>
                {SEASONS.map((s) => {
                  const y = c.years.find((x) => x.season === s);
                  return (
                    <td
                      key={s}
                      className={`num whitespace-nowrap ${y && y.status !== "guaranteed" && y.status !== "dead" ? "text-muted-foreground" : ""}`}
                    >
                      {y ? (
                        m1(y.salary)
                      ) : c.freeAgency?.season === s ? (
                        <span className="text-footer text-muted-foreground">
                          {c.freeAgency.type}
                        </span>
                      ) : (
                        ""
                      )}
                      {y && <SeasonTag status={y.status} />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 font-semibold">
              <td className="sticky left-0 bg-panel">Total</td>
              {v.outlook.map((o) => (
                <td key={o.season} className="num">
                  {m1(o.teamSalary)}
                </td>
              ))}
            </tr>
            <tr>
              <td className="sticky left-0 bg-panel text-muted-foreground">
                <Tip tip="Salary in option years and non-guaranteed seasons: counted in the total, but not locked in.">
                  In options / NG
                </Tip>
              </td>
              {v.options.map((o, i) => (
                <td key={i} className="num text-muted-foreground">
                  {o ? m1(o) : "–"}
                </td>
              ))}
            </tr>
            <tr>
              <td className="sticky left-0 bg-panel text-muted-foreground">Status</td>
              {v.outlook.map((o) => (
                <td key={o.season} className="num">
                  <CapChip position={o.position} />
                </td>
              ))}
            </tr>
            <tr>
              <td className="sticky left-0 bg-panel text-muted-foreground">
                <Tip term="tax">Tax bill</Tip>
              </td>
              {v.outlook.map((o) => (
                <td key={o.season} className="num">
                  {o.tax > 0 ? m1(o.tax) : "–"}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </Panel>
      <p className="text-footer text-muted-foreground">
        PO player option · TO team option · NG not guaranteed (grey: not locked in). Options count
        as picked up; cap holds aren&apos;t here. *Lines after 2026-27 assume the cap rises{" "}
        {(CAP_GROWTH * 100).toFixed(1)}% a year. Contracts:{" "}
        <a href={CONTRACT_YEARS_SOURCE.url} className="underline">
          {CONTRACT_YEARS_SOURCE.name}
        </a>
        , {CONTRACT_YEARS_SOURCE.asOf}.
      </p>
    </Workspace>
  );
}

const KIND_NOTE: Record<string, string> = {
  decline: "Option",
  waive: "Waive",
  stretch: "Stretch",
  dump: "Dump",
};

function LinePanel({ l }: { l: LineView }) {
  const plan = l.plan.length > 1;
  return (
    <Panel
      title={`Under ${l.name}`}
      action={<span className="text-footer text-low">{m1(l.over)} over</span>}
    >
      {plan && (
        <div className="border-b px-3 py-2">
          <p className="label pb-1">Cheapest plan · {l.plan.length} moves</p>
          <ol className="flex flex-col gap-0.5 text-link">
            {l.plan.map((m) => (
              <li key={m.label} className="flex justify-between gap-2">
                <span className="truncate">{m.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{m1(m.after)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <table className="dt">
        <thead>
          <tr>
            <Th tip="Decline an option, waive, stretch (spread dead money over more years) or dump in a trade to a team with room.">
              Move
            </Th>
            <Th num tip="Payroll it takes off this season. ✓ clears the line on its own.">
              Saves
            </Th>
            <Th
              num
              tip="Market value of the player's projected play this season: what the move gives up on the court."
            >
              Loses
            </Th>
          </tr>
        </thead>
        <tbody>
          {l.moves.slice(0, 8).map((m) => (
            <tr key={m.label} title={m.note}>
              <td>
                <span className="flex items-baseline gap-1">
                  <span className="chip shrink-0 border-border text-muted-foreground">
                    {KIND_NOTE[m.kind]}
                  </span>
                  <PlayerName card={m.card} className="!whitespace-normal" />
                </span>
              </td>
              <td className={`num ${m.clears ? "text-accent" : ""}`}>
                {m1(m.saves)}
                {m.clears && " ✓"}
              </td>
              <td className="num text-muted-foreground">{m1(m.valueLost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 py-2 text-footer text-muted-foreground">
        ✓ clears the line alone. Stretch spreads dead money over 2× the years left + 1; a dump needs
        a team with room or an exception.
      </p>
    </Panel>
  );
}
