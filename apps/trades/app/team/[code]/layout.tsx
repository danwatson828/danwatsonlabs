import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamLogo } from "@/components/team-mark";
import { TeamTabs } from "@/components/team-tabs";
import { teamColor } from "@/lib/team-brand";
import { CapChip, m1 } from "@/components/ui";
import { NBA_TEAMS } from "@/lib/nba-teams";
import { TEAMS } from "@/lib/league";
import { pct } from "@/lib/briefing";
import { ordinal } from "@/lib/ranks";
import { forecastOf, standingsOf, teamNow } from "@/lib/season";
import { Tip } from "@/components/tip";

export const dynamicParams = false;
export const generateStaticParams = () => NBA_TEAMS.map((t) => ({ code: t.code }));

/** The team workspace: who they are and where they sit, always on top; tabs underneath. */
export default async function TeamLayout({ params, children }: LayoutProps<"/team/[code]">) {
  const { code } = await params;
  const t = TEAMS.find((x) => x.code === code);
  if (!t) notFound();
  const now = teamNow(code);
  const f = forecastOf(code);
  const seed = now ? standingsOf(now.conference).findIndex((x) => x.code === code) + 1 : 0;
  const division = TEAMS.filter((x) => x.division === t.division && x.code !== code);
  return (
    <div className="flex flex-col">
      <div
        className="border-b border-t-4 bg-panel px-3 pt-2 md:px-4"
        style={{ borderTopColor: teamColor(code) }}
      >
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 pb-2 md:pb-0">
          <div className="min-w-0">
            <p className="hidden text-footer text-muted-foreground sm:block">
              {t.conference} · {t.division} ·{" "}
              {division.map((d, i) => (
                <span key={d.code}>
                  {i > 0 && " "}
                  <Link href={`/team/${d.code}`} className="hover:text-ink hover:underline">
                    {d.code}
                  </Link>
                </span>
              ))}
            </p>
            <h1 className="flex items-center gap-2 text-title font-semibold tracking-tight text-ink">
              <TeamLogo code={code} size={28} />
              <span className="truncate">{t.name}</span>
              <span className="sm:hidden">
                <CapChip position={t.position} />
              </span>
            </h1>
          </div>
          <dl className="grid w-full grid-cols-4 gap-x-3 gap-y-1 pb-1 text-link sm:flex sm:w-auto sm:flex-wrap sm:gap-x-6">
            {now && (
              <Fact
                label="Record"
                value={`${now.wins}–${now.losses} · ${ordinal(seed)}`}
                title={`${ordinal(seed)} in the ${now.conference} today`}
              />
            )}
            {f && (
              <Fact
                label="Forecast"
                value={`${f.p50} wins`}
                title={`Likely ${f.p25}–${f.p75}, 8 in 10 between ${f.p10} and ${f.p90}`}
              />
            )}
            {f && (
              <Fact
                label="Top 6"
                value={pct(f.playoff)}
                title={`Play-in ${pct(f.playIn)}, out ${pct(f.miss)}`}
              />
            )}
            <Fact
              label="Payroll"
              value={m1(t.payroll)}
              title="Team salary on the books this season (2026-27), against the cap, tax and aprons."
            />
            <div className="hidden items-center sm:flex">
              <dt className="sr-only">Cap position</dt>
              <dd>
                <CapChip position={t.position} />
              </dd>
            </div>
          </dl>
        </div>
        <div className="hidden md:block">
          <TeamTabs code={code} />
        </div>
      </div>
      {children}
    </div>
  );
}

function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="label">
        {title ? (
          <Tip tip={title} side="bottom" align="end">
            {label}
          </Tip>
        ) : (
          label
        )}
      </dt>
      <dd className="font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
