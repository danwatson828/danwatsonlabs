import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { capStatus } from "@/lib/cap-status";
import { money } from "@/lib/format";
import { fullName, NBA_TEAMS, teamByCode } from "@/lib/nba-teams";
import {
  CAP_GROWTH,
  CONTRACT_YEARS_SOURCE,
  OUTLOOK_YEARS,
  SEASONS,
  teamOutlook,
  type CellStatus,
} from "@/lib/team-outlook";

export const dynamicParams = false;
export const generateStaticParams = () => NBA_TEAMS.map((t) => ({ code: t.code }));

export async function generateMetadata({
  params,
}: PageProps<"/team/[code]/cap">): Promise<Metadata> {
  const team = teamByCode((await params).code);
  return {
    title: team ? `${fullName(team)} cap outlook · NBA Front Office Hub` : "Team not found",
  };
}

const TAG: Record<CellStatus, string | undefined> = {
  guaranteed: undefined,
  player: "Player option",
  team: "Team option",
  nonGuaranteed: "Not guaranteed",
  dead: "Dead money",
};

export default async function CapOutlookPage({ params }: PageProps<"/team/[code]/cap">) {
  const team = teamByCode((await params).code);
  const data = team && teamOutlook(team.code);
  if (!team || !data) notFound();

  const now = data.outlook[0]!;
  const next = data.outlook[1]!;
  const gap = (o: typeof next) =>
    o.position.underCap > 0
      ? `${money(o.position.underCap)} under the cap`
      : capStatus(o.position).label.toLowerCase();
  const lead = `${capStatus(now.position).label} this season at ${money(now.teamSalary)}. ${money(next.teamSalary)} is already committed for ${next.season}, ${gap(next)} before cap holds and new signings.`;

  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        context={
          <Link href={`/team/${team.code}`} className="underline">
            {fullName(team)}
          </Link>
        }
        title="Cap outlook"
        lead={lead}
        note={
          <>
            Contracts from{" "}
            <a href={CONTRACT_YEARS_SOURCE.url} className="underline">
              {CONTRACT_YEARS_SOURCE.name}
            </a>{" "}
            as of {CONTRACT_YEARS_SOURCE.asOf}. Options count as if picked up. Cap holds and future
            signings aren&apos;t here, so later seasons will fill up. Lines after 2026-27 assume the
            cap rises {(CAP_GROWTH * 100).toFixed(1)}% a year, the average of the last three.
          </>
        }
      />

      <section aria-labelledby="by-season" className="flex flex-col gap-3">
        <h2 id="by-season" className="text-heading text-ink">
          Season by season
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {data.outlook.map((o, i) => {
            const t = data.totals[i]!;
            const status = capStatus(o.position);
            const league = OUTLOOK_YEARS[i]!;
            return (
              <li
                key={o.season}
                className="flex flex-col gap-1 rounded-lg border bg-background p-4"
              >
                <span className="text-footer text-muted-foreground">
                  {o.season}
                  {league.projected && " (projected lines)"}
                </span>
                <span className="text-heading font-semibold tabular-nums text-ink">
                  {money(t.all)}
                </span>
                <span className={`font-semibold ${status.tight ? "text-low" : "text-ink"}`}>
                  {status.label}
                </span>
                <span className="text-footer text-muted-foreground">
                  {t.options > 0 && `${money(t.options)} in options or non-guaranteed. `}
                  {o.tax > 0 && `Tax about ${money(o.tax)}. `}
                  Cap {money(league.salaryCap)}, tax {money(league.taxLevel)}.
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="sheet" className="flex flex-col gap-3">
        <h2 id="sheet" className="text-heading text-ink">
          Every contract
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] border-collapse text-blurb">
            <thead>
              <tr className="border-b text-left text-footer text-muted-foreground">
                <th className="sticky left-0 bg-background py-2 pr-3 font-semibold">Player</th>
                {SEASONS.map((s) => (
                  <th key={s} className="py-2 pr-3 text-right font-semibold">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.rows.map((r) => (
                <tr key={r.name + (r.dead ? "-dead" : "")}>
                  <td className="sticky left-0 bg-background py-2 pr-3 text-ink">
                    {r.name}
                    {r.dead && (
                      <span className="block text-footer text-muted-foreground">Waived</span>
                    )}
                  </td>
                  {SEASONS.map((s) => {
                    const c = r.cells[s];
                    const tag = c && TAG[c.status];
                    return (
                      <td
                        key={s}
                        className={`py-2 pr-3 text-right tabular-nums ${c?.status === "guaranteed" || c?.status === "dead" ? "text-ink" : "text-muted-foreground"}`}
                      >
                        {c ? money(c.salary) : r.freeAgency?.season === s ? r.freeAgency.type : ""}
                        {tag && <span className="block text-footer">{tag}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="border-t-2 font-semibold">
                <td className="sticky left-0 bg-background py-2 pr-3 text-ink">Total</td>
                {data.totals.map((t) => (
                  <td key={t.season} className="py-2 pr-3 text-right tabular-nums text-ink">
                    {money(t.all)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-footer text-muted-foreground">
          UFA or RFA marks the season a player becomes a free agent. Grey amounts aren&apos;t locked
          in yet: options and non-guaranteed seasons.
        </p>
      </section>
    </div>
  );
}
