import { readable } from "@dwl/cba-rules";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SigningCheck } from "@/components/signing-check";
import { CONTRACT_YEARS_SOURCE } from "@/lib/player-value";
import { tradeTeams } from "@/lib/trade-teams";

export const metadata: Metadata = { title: "Sign a free agent · Front Office" };

export default async function SignPage({ searchParams }: PageProps<"/sign">) {
  const { team } = await searchParams;
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <PageHeader
        context="Rules tool"
        title="Sign a free agent"
        lead="Pick a team and make an offer. Teams over the cap can only sign players through a few exceptions; we'll show which one fits, if any, and what it locks the team into."
        note={
          <>
            Real 2026-27 salaries as of {readable(CONTRACT_YEARS_SOURCE.asOf)}, from{" "}
            <a href={CONTRACT_YEARS_SOURCE.url} className="underline">
              {CONTRACT_YEARS_SOURCE.name}
            </a>
            . We don&apos;t know which exceptions a team has already used or whether it&apos;s
            hard-capped, so it may have less room than this shows. From January 10 most exceptions
            also shrink a little every day, and we show the full amount. Keeping your own player
            works differently:{" "}
            <Link href="/resign" className="underline">
              Re-sign a player
            </Link>
          </>
        }
      />
      <SigningCheck
        teams={tradeTeams()}
        initialTeam={typeof team === "string" ? team : undefined}
      />
    </div>
  );
}
