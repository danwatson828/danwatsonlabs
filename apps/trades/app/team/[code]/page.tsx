import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlayerName } from "@/components/player-name";
import { PlayerTable } from "@/components/player-table";
import { TeamSim } from "@/components/sim";
import { TeamRail, Workspace } from "@/components/team-rail";
import { m1, one, Panel, signed, Stat } from "@/components/ui";
import type { PlayerCard } from "@/lib/league";
import { SIM_MODEL, SIM_TEAMS } from "@/lib/model-lab";
import { ROTATION, ROTATION_RANK, teamView, type LineView } from "@/lib/team-view";

export async function generateMetadata({ params }: PageProps<"/team/[code]">): Promise<Metadata> {
  const v = teamView((await params).code);
  return { title: v ? `${v.summary.name} · Front Office` : "Team not found" };
}

export default async function TeamOverview({ params }: PageProps<"/team/[code]">) {
  const v = teamView((await params).code);
  if (!v) notFound();
  const code = v.summary.code;
  const rot = ROTATION_RANK.get(code)!;
  const live = v.cards.filter((c) => !c.dead && c.surplus !== undefined);
  const best = live.toSorted((a, b) => b.surplus! - a.surplus!).slice(0, 4);
  const worst = live
    .toSorted((a, b) => a.surplus! - b.surplus!)
    .filter((c) => c.surplus! < 0)
    .slice(0, 4);
  const binding = v.lines.find((l) => l.over > 0);

  return (
    <Workspace rail={<TeamRail v={v} />}>
      <div className="panel grid grid-cols-2 gap-4 p-3 sm:grid-cols-4">
        <Stat
          label="Payroll 26-27"
          value={m1(v.outlook[0]!.teamSalary)}
          sub={`${v.cards.filter((c) => !c.dead).length} contracts`}
        />
        <Stat
          label="Committed 27-28"
          value={m1(v.outlook[1]!.teamSalary)}
          sub="Options as picked up"
        />
        <Stat
          label="Rotation"
          value={`#${rot.rank}`}
          sub={`Top ${ROTATION} project ${one(rot.total)} GS`}
        />
        <Stat
          label="Contract value"
          value={signed(v.summary.surplus)}
          sub="Worth minus pay, all deals"
          tone={v.summary.surplus < 0 ? "low" : "good"}
        />
      </div>

      <TeamSim code={code} teams={SIM_TEAMS} model={SIM_MODEL} />

      <div className="grid gap-3 lg:grid-cols-2">
        <Levers line={binding} code={code} />
        <Panel title="Contracts" bodyClass="grid grid-cols-2 divide-x">
          <ValueList title="Best value" cards={best} />
          <ValueList
            title="Costing most"
            cards={worst}
            empty="No deal pays more than it's worth."
          />
        </Panel>
      </div>

      <Panel
        title="Upgrade targets"
        action={
          <span className="text-footer text-muted-foreground">
            Project above your #{ROTATION} man ({one(v.bar)}), best value first
          </span>
        }
        bodyClass="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-3"
      >
        {v.targets.slice(0, 6).map((p) => (
          <div key={p.key} className="flex flex-col gap-1 bg-panel p-3">
            <div className="flex items-baseline justify-between gap-2">
              <PlayerName card={p} />
              <Link
                href={`/team/${p.team}`}
                className="text-footer text-muted-foreground hover:underline"
              >
                {p.team}
              </Link>
            </div>
            <p className="text-footer tabular-nums text-muted-foreground">
              Proj {one(p.gs)} · #{p.rank} · {m1(p.salary)} thru {p.thru ?? "–"} ·{" "}
              <span className={(p.surplus ?? 0) < 0 ? "text-low" : "text-accent"}>
                {p.surplus !== undefined ? signed(p.surplus) : "–"}
              </span>
            </p>
            <Link
              href={`/team/${code}/trade?with=${p.team}&get=${encodeURIComponent(p.key)}`}
              className="text-footer font-semibold text-ink underline"
            >
              Build a trade →
            </Link>
          </div>
        ))}
      </Panel>

      <Panel
        title={`Rotation: top ${ROTATION} projected`}
        action={
          <Link
            href={`/team/${code}/roster`}
            className="text-footer font-semibold text-ink underline"
          >
            Full roster
          </Link>
        }
      >
        <PlayerTable
          players={v.rotation}
          cols={["pos", "age", "gs", "rank", "salary", "worth", "surplus", "window"]}
        />
      </Panel>
    </Workspace>
  );
}

function Levers({ line, code }: { line?: LineView; code: string }) {
  if (!line)
    return (
      <Panel title="Cap levers" bodyClass="p-3 text-link">
        Under the tax. No line forces a move this season; room under the tax is how much salary a
        trade can add without a bill.
      </Panel>
    );
  const shown = line.plan.length > 1 ? line.plan : line.moves.slice(0, 4);
  return (
    <Panel
      title={`Get under ${line.name}`}
      action={
        <Link href={`/team/${code}/cap`} className="text-footer font-semibold text-ink underline">
          All options
        </Link>
      }
    >
      <p className="px-3 pt-2 text-footer text-muted-foreground">
        {m1(line.over)} over {line.name} ({m1(line.amount)}).{" "}
        {line.plan.length > 1
          ? `No single move clears it; cheapest plan, ${line.plan.length} moves:`
          : "Cheapest moves first:"}
      </p>
      <ul className="divide-y">
        {shown.map((m) => (
          <li
            key={m.label}
            className="flex items-baseline justify-between gap-3 px-3 py-1.5 text-link"
          >
            <span className="min-w-0 truncate">{m.label}</span>
            <span
              className={`shrink-0 tabular-nums ${m.clears ? "text-accent" : "text-muted-foreground"}`}
            >
              −{m1(m.saves)}
              {m.clears && " ✓"}
            </span>
          </li>
        ))}
        {!shown.length && (
          <li className="px-3 py-2 text-footer">No move on the books gets there alone.</li>
        )}
      </ul>
    </Panel>
  );
}

function ValueList({
  title,
  cards,
  empty,
}: {
  title: string;
  cards: PlayerCard[];
  empty?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="label px-3 pt-2">{title}</p>
      <ul>
        {cards.map((c) => (
          <li key={c.key} className="flex items-baseline justify-between gap-2 px-3 py-1 text-link">
            <PlayerName card={c} className="min-w-0" />
            <span
              className={`shrink-0 tabular-nums ${c.surplus! < 0 ? "text-low" : "text-accent"}`}
            >
              {signed(c.surplus!)}
            </span>
          </li>
        ))}
        {!cards.length && <li className="px-3 py-1 text-footer text-muted-foreground">{empty}</li>}
      </ul>
    </div>
  );
}
