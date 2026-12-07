import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LEAGUE_2026_27 as L } from "@dwl/cba-rules";
import { PageHeader } from "@/components/page-header";
import { capStatus } from "@/lib/cap-status";
import { money } from "@/lib/format";
import { fullName, NBA_TEAMS, teamByCode } from "@/lib/nba-teams";
import { playerIdByName } from "@/lib/players";
import { ageOf, CONTRACTS_SOURCE, rosterOf } from "@/lib/rosters";

export const dynamicParams = false;
export const generateStaticParams = () => NBA_TEAMS.map((t) => ({ code: t.code }));

export async function generateMetadata({ params }: PageProps<"/team/[code]">): Promise<Metadata> {
  const team = teamByCode((await params).code);
  return { title: team ? `${fullName(team)} · NBA Front Office Hub` : "Team not found" };
}

const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

const ACTIONS = [
  { href: "/trade", label: "Check a trade", note: "Does a deal work under the cap rules?" },
  { href: "/search", label: "Find a deal", note: "Packages other teams could send back." },
  { href: "/sign", label: "Sign a free agent", note: "Which exception an offer fits." },
  { href: "/waive", label: "Waive a player", note: "What it costs, stretched or not." },
];

const LINES = [
  { label: "Cap", value: L.salaryCap },
  { label: "Tax", value: L.taxLevel },
  { label: "1st apron", value: L.firstApron },
  { label: "2nd apron", value: L.secondApron },
];

export default async function TeamPage({ params }: PageProps<"/team/[code]">) {
  const team = teamByCode((await params).code);
  const roster = team && rosterOf(team.code);
  if (!team || !roster) notFound();
  const pos = roster.position;
  const status = capStatus(pos);
  const standard = roster.players.filter((p) => p.standard);
  const twoWay = roster.players.filter((p) => !p.standard);
  const neighbors = NBA_TEAMS.filter((t) => t.division === team.division && t !== team);

  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        context={`${team.conference}ern Conference · ${team.division}`}
        title={fullName(team)}
        lead={pos.headline}
        note={`2026-27 salaries of players on the roster, as of ${CONTRACTS_SOURCE.asOf}. Dead money and cap holds aren't included, so the real cap number can be higher.`}
      />

      <section aria-labelledby="cap" className="flex flex-col gap-4">
        <h2 id="cap" className="sr-only">
          Cap position
        </h2>
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Fact label="Payroll" value={money(roster.salaryTotal)} />
          <Fact label="Where it sits" value={status.label} tight={status.tight} words />
          <Fact label="Standard contracts" value={`${roster.standardCount} of 15`} />
          <Fact label="Two-way" value={`${twoWay.length} of 3`} />
        </dl>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-footer text-muted-foreground md:grid-cols-4">
          {LINES.map((l) => {
            const gap = l.value - roster.salaryTotal;
            return (
              <li key={l.label}>
                {l.label} {money(l.value)}:{" "}
                <span className={gap < 0 ? "text-low" : "text-ink"}>
                  {money(Math.abs(gap))} {gap < 0 ? "over" : "under"}
                </span>
              </li>
            );
          })}
        </ul>
        <Link
          href={`/team/${team.code}/cap`}
          className="text-link font-semibold text-ink underline"
        >
          Cap outlook: every contract, season by season →
        </Link>
      </section>

      <section aria-labelledby="moves" className="flex flex-col gap-3">
        <h2 id="moves" className="text-heading text-ink">
          Make a move
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ACTIONS.map((a) => (
            <li key={a.href}>
              <Link
                href={`${a.href}?team=${team.code}`}
                className="flex h-full flex-col gap-1 rounded-lg border bg-background p-4 hover:border-slot-border hover:bg-slot"
              >
                <span className="font-semibold text-ink">{a.label} →</span>
                <span className="text-footer text-muted-foreground">{a.note}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-footer text-muted-foreground">
          Trades and signings open with this team picked.
        </p>
      </section>

      <section aria-labelledby="roster" className="flex flex-col gap-3">
        <h2 id="roster" className="text-heading text-ink">
          Roster
        </h2>
        <table className="w-full border-collapse text-blurb">
          <thead>
            <tr className="border-b text-left text-footer text-muted-foreground">
              <th className="py-2 pr-3 font-semibold">Player</th>
              <th className="py-2 pr-3 font-semibold">Pos</th>
              <th className="py-2 pr-3 text-right font-semibold">Age</th>
              <th className="py-2 text-right font-semibold">2026-27</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {[...standard, ...twoWay].map((p) => (
              <tr key={p.espnId}>
                <td className="py-2 pr-3 text-ink">
                  {playerIdByName(p.name) ? (
                    <Link
                      href={`/player/${playerIdByName(p.name)}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {p.name}
                    </Link>
                  ) : (
                    p.name
                  )}
                </td>
                <td className="py-2 pr-3 text-muted-foreground">{p.position}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                  {ageOf(p.birthDate) ?? "–"}
                </td>
                <td className="py-2 text-right tabular-nums text-ink">
                  {p.standard && p.salary ? dollars(p.salary) : "Two-way"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-footer text-muted-foreground">
          Age on Feb 1, 2027. Source:{" "}
          <a href={CONTRACTS_SOURCE.url} className="underline">
            {CONTRACTS_SOURCE.name}
          </a>
          .
        </p>
      </section>

      <nav
        aria-label={`Other ${team.division} teams`}
        className="flex flex-col gap-2 border-t pt-6"
      >
        <h2 className="text-footer font-semibold text-muted-foreground">
          Others in the {team.division}
        </h2>
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {neighbors.map((t) => (
            <li key={t.code}>
              <Link href={`/team/${t.code}`} className="text-link font-semibold text-ink underline">
                {fullName(t)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function Fact({
  label,
  value,
  tight,
  words,
}: {
  label: string;
  value: string;
  tight?: boolean;
  /** A short phrase rather than a number: set smaller so it fits. */
  words?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-background p-4">
      <dt className="text-footer text-muted-foreground">{label}</dt>
      <dd
        className={`font-semibold ${words ? "text-lead" : "text-heading tabular-nums"} ${tight ? "text-low" : "text-ink"}`}
      >
        {value}
      </dd>
    </div>
  );
}
