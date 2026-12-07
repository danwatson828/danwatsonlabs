import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamLogo } from "@/components/team-mark";
import { TeamTabs } from "@/components/team-tabs";
import { teamColor } from "@/lib/team-brand";
import { CapChip, m1 } from "@/components/ui";
import { NBA_TEAMS } from "@/lib/nba-teams";
import { TEAMS } from "@/lib/league";
import { ROTATION_RANK } from "@/lib/team-view";

export const dynamicParams = false;
export const generateStaticParams = () => NBA_TEAMS.map((t) => ({ code: t.code }));

/** The team workspace: who they are and where they sit, always on top; tabs underneath. */
export default async function TeamLayout({ params, children }: LayoutProps<"/team/[code]">) {
  const { code } = await params;
  const t = TEAMS.find((x) => x.code === code);
  if (!t) notFound();
  const rot = ROTATION_RANK.get(code);
  const division = TEAMS.filter((x) => x.division === t.division && x.code !== code);
  return (
    <div className="flex flex-col">
      <div
        className="border-b border-t-4 bg-panel px-3 pt-2 md:px-4"
        style={{ borderTopColor: teamColor(code) }}
      >
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <p className="text-footer text-muted-foreground">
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
              {t.name}
            </h1>
          </div>
          <dl className="flex flex-wrap gap-x-6 gap-y-1 pb-1 text-link">
            <Fact
              label="Last season"
              value={t.wins !== undefined ? `${t.wins}–${t.losses}` : "–"}
            />
            <Fact
              label="Rotation"
              value={rot ? `#${rot.rank}` : "–"}
              title="Rank of the top 8 projected players, summed"
            />
            <Fact label="Payroll 26-27" value={m1(t.payroll)} />
            <div className="flex items-center">
              <CapChip position={t.position} />
            </div>
          </dl>
        </div>
        <TeamTabs code={code} />
      </div>
      {children}
    </div>
  );
}

function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="flex flex-col" title={title}>
      <dt className="label">{label}</dt>
      <dd className="font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
