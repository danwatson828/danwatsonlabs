import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { TeamLogo } from "@/components/team-mark";
import { TEAMS } from "@/lib/league";

export const metadata: Metadata = { title: "Build a trade · Front Office" };

/**
 * The door to the trade lab, which checks a deal, finds deals and simulates them in one place.
 * With a team in the link it goes straight there.
 */
export default async function TradePage({ searchParams }: PageProps<"/trade">) {
  const { team } = await searchParams;
  if (TEAMS.some((t) => t.code === team)) redirect(`/team/${team}/trade`);
  return (
    <div className="page-container flex flex-col gap-8 py-10 md:py-14">
      <PageHeader
        title="Build a trade"
        lead="Pick your team. Then choose who you'd send and who you'd want back, and we'll tell you if it's legal, what it costs, and whether it makes you better. Stuck? It'll suggest deals too."
      />
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {TEAMS.toSorted((a, b) => a.name.localeCompare(b.name)).map((t) => (
          <li key={t.code}>
            <Link
              href={`/team/${t.code}/trade`}
              className="panel flex min-h-12 items-center gap-2 px-3 py-2 text-link font-semibold text-ink hover:border-ink/30"
            >
              <TeamLogo code={t.code} size={22} />
              <span>{t.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
