import type { Metadata } from "next";
import Link from "next/link";
import { PlayerName } from "@/components/player-name";
import { Th } from "@/components/tip";
import { m1, one, Panel, plus, signed } from "@/components/ui";
import { FREE_AGENTS, NEXT_CAP, NEXT_SEASON, OPTIONS, ROOM } from "@/lib/free-agents";
import type { FreeAgentRow, OptionRow, RoomRow } from "@/lib/free-agents";
import { CAP_GROWTH, CONTRACT_YEARS_SOURCE } from "@/lib/player-value";
import { readable } from "@dwl/cba-rules";

export const metadata: Metadata = { title: "Free agents · Front Office" };

const TOP = 20;
const th = "text-left";
const worth = (n?: number) => (n === undefined ? "–" : m1(n));

function Rest({
  count,
  what,
  children,
}: {
  count: number;
  what: string;
  children: React.ReactNode;
}) {
  return count > 0 ? (
    <details className="border-t">
      <summary className="cursor-pointer px-3 py-2 text-footer font-semibold text-ink">
        {count} more {what}
      </summary>
      {children}
    </details>
  ) : null;
}

function FreeAgentTable({ rows }: { rows: FreeAgentRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="dt">
        <thead>
          <tr>
            <th className={th}>Player</th>
            <th className={th}>Team</th>
            <th className="num">Worth</th>
            <th className="num">Paid now</th>
            <th className="num">GS</th>
            <Th num term="impact">
              Impact
            </Th>
            <th className="num">Age</th>
            <Th tip="RFA: his team can match any offer. UFA: he can sign anywhere.">Type</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ card, type, worth: w }) => (
            <tr key={card.key}>
              <td>
                <PlayerName card={card} />
              </td>
              <td>{card.team}</td>
              <td className="num font-semibold text-ink">{worth(w)}</td>
              <td className="num">{m1(card.salary)}</td>
              <td className="num">{one(card.now)}</td>
              <td className="num">
                {card.impact?.enough ? plus(card.impact.off + card.impact.def) : "–"}
              </td>
              <td className="num">{card.age ?? "–"}</td>
              <td>{type}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OptionTable({ rows }: { rows: OptionRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="dt">
        <thead>
          <tr>
            <th className={th}>Player</th>
            <th className={th}>Team</th>
            <th className={th}>Decides</th>
            <th className="num">Option</th>
            <th className="num">Worth</th>
            <th className="num">Gap</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.card.key}>
              <td>
                <PlayerName card={o.card} />
              </td>
              <td>{o.card.team}</td>
              <td>{o.holder === "player" ? "Player" : "Team"}</td>
              <td className="num">{m1(o.salary)}</td>
              <td className="num">{worth(o.worth)}</td>
              <td className="num font-semibold text-ink">
                {o.gap === undefined ? "–" : signed(o.gap)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoomTable({ rows }: { rows: RoomRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="dt">
        <thead>
          <tr>
            <th className={th}>Team</th>
            <th className="num">Committed</th>
            <th className="num">Room</th>
            <th className="num">Without options</th>
            <th className="num">Own free agents</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.code}>
              <td>
                <Link
                  href={`/team/${r.code}/summer`}
                  className="font-semibold text-ink hover:underline"
                >
                  {r.code}
                </Link>
              </td>
              <td className="num">{m1(r.committed)}</td>
              <td className="num font-semibold text-ink">{r.room > 0 ? m1(r.room) : "None"}</td>
              <td className="num">{r.most > 0 ? m1(r.most) : "None"}</td>
              <td className="num">{r.own}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function FreeAgentsPage() {
  const room = ROOM.filter((r) => r.room > 0);
  const could = ROOM.filter((r) => r.room <= 0 && r.most > 0);
  const shown = room.length >= 8 ? room : ROOM.slice(0, 8);
  const restricted = FREE_AGENTS.filter((f) => f.type === "RFA").length;
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <div>
        <h1 className="text-title font-semibold tracking-tight text-ink">
          Free agents, summer {NEXT_SEASON.slice(0, 4)}
        </h1>
        <p className="mt-1 max-w-3xl text-link text-body">
          {FREE_AGENTS.length} players have contracts that end this season, {restricted} of them
          restricted. {OPTIONS.length} more have an option. {room.length}{" "}
          {room.length === 1 ? "team has" : "teams have"} cap room as the books stand, and{" "}
          {could.length} more could make some by turning down options.
        </p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 xl:grid-cols-2">
        <Panel
          title="Contracts ending"
          action={
            <span className="text-footer text-muted-foreground">Worth is for {NEXT_SEASON}</span>
          }
        >
          <FreeAgentTable rows={FREE_AGENTS.slice(0, TOP)} />
          <Rest count={FREE_AGENTS.length - TOP} what="free agents">
            <FreeAgentTable rows={FREE_AGENTS.slice(TOP)} />
          </Rest>
        </Panel>
        <div className="flex min-w-0 flex-col gap-3">
          <Panel title="Cap room before cap holds">
            <RoomTable rows={shown} />
            <Rest count={ROOM.length - shown.length} what="teams">
              <RoomTable rows={ROOM.slice(shown.length)} />
            </Rest>
          </Panel>
          <Panel
            title="Options"
            action={
              <span className="text-footer text-muted-foreground">Gap is worth minus option</span>
            }
          >
            <OptionTable rows={OPTIONS.slice(0, 15)} />
            <Rest count={OPTIONS.length - 15} what="options">
              <OptionTable rows={OPTIONS.slice(15)} />
            </Rest>
          </Panel>
        </div>
      </div>
      <details className="max-w-3xl text-footer text-muted-foreground">
        <summary className="cursor-pointer text-link">How the numbers work</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>
            Worth: what teams pay now for the level of play he&apos;s projected to have in{" "}
            {NEXT_SEASON}, raised with the cap. It&apos;s an estimate, not a prediction of the
            contract he signs, and it can&apos;t go above the league&apos;s max salary.
          </li>
          <li>
            Restricted: his team can keep him by matching any offer. Unrestricted: he can sign
            anywhere.
          </li>
          <li>
            Room: a projected {m1(NEXT_CAP)} cap ({(CAP_GROWTH * 100).toFixed(1)}% growth, the
            recent average) minus every salary on next season&apos;s books, options included.
            Without options: the same, if every option is turned down and every non-guaranteed deal
            is dropped.
          </li>
          <li>
            A team&apos;s own free agents also count against its cap until they sign or it gives up
            its rights to them (cap holds). Draft picks and empty roster spots count too. None of
            those are taken out here, so real room will be smaller. Pick a team to plan its summer
            with all of it counted.
          </li>
          <li>
            Contracts: {CONTRACT_YEARS_SOURCE.name}, as of {readable(CONTRACT_YEARS_SOURCE.asOf)}.
            Extensions signed since then aren&apos;t in it.
          </li>
        </ul>
      </details>
    </div>
  );
}
