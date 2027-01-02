import { readable } from "@dwl/cba-rules";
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
          <TaxCalculator
            key={v.summary.code}
            payroll={now.teamSalary}
            league={LEAGUE_YEARS[0]!}
            isRepeater={now.repeater}
          />
          <Panel title="Where it sits" action={<CapChip position={now.position} />} bodyClass="p-3">
            <CapBar payroll={now.teamSalary} lines={LEAGUE_YEARS[0]!} />
          </Panel>
          {over.length ? (
            over.map((l) => <LinePanel key={l.line} l={l} />)
          ) : (
            <Panel title="Room under the tax" bodyClass="p-3 text-link">
              They&apos;re {m1(LEAGUE_YEARS[0]!.taxLevel - now.teamSalary)} under the tax, so nobody
              has to go. That&apos;s also how much payroll they can add before the tax kicks in.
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
                  {c.dead && <span className="ml-1 text-footer text-muted-foreground">waived</span>}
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
                <Tip tip="Part of the total that isn't locked in yet: option years and seasons that aren't guaranteed.">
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
        PO is a player option, TO a team option, NG not guaranteed. Grey salaries aren&apos;t locked
        in. We count every option as picked up and leave out cap holds. *After 2026-27, we assume
        the cap grows {(CAP_GROWTH * 100).toFixed(1)}% a year. Tax bills use the higher repeater
        rates after three tax seasons in four, counting the ones shown here. Contracts from{" "}
        <a href={CONTRACT_YEARS_SOURCE.url} className="underline">
          {CONTRACT_YEARS_SOURCE.name}
        </a>
        , {readable(CONTRACT_YEARS_SOURCE.asOf)}.
      </p>
    </Workspace>
  );
}

const KIND_NOTE: Record<string, string> = {
  decline: "Option",
  waive: "Waive",
  stretch: "Stretch",
  dump: "Trade",
};

function LinePanel({ l }: { l: LineView }) {
  const plan = l.plan.length > 1;
  return (
    <Panel
      title={`Getting under ${l.name}`}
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
            <Th tip="Trade a player and take nothing back, or waive someone whose salary isn't guaranteed yet.">
              Move
            </Th>
            <Th
              num
              tip="How much payroll it takes off this season. ✓ means it gets them under by itself."
            >
              Saves
            </Th>
            <Th
              num
              tip="What they'd give up: his play this season at today's prices, or what his whole deal is worth beyond his pay if that's more. Rookies count at what their draft slot usually returns, updated by their games."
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
        ✓ gets them under by itself. Trading a player for nothing only works if the other team has
        cap room or a big enough exception. Waiving someone now still costs what he&apos;s earned so
        far, and stretching a contract can&apos;t lower this season&apos;s number once the season
        starts.
      </p>
    </Panel>
  );
}
