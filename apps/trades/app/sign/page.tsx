import { readable } from "@dwl/cba-rules";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SigningCheck } from "@/components/signing-check";
import { CONTRACT_YEARS_SOURCE } from "@/lib/player-value";
import { tradeTeams } from "@/lib/trade-teams";

export const metadata: Metadata = { title: "Can we sign him? · Front Office" };

export default async function SignPage({ searchParams }: PageProps<"/sign">) {
  const { team } = await searchParams;
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="Can we sign him?"
        lead="Pick a team and make an offer. Teams over the cap can only sign players through a few exceptions; we'll show which one fits, if any, and what it locks the team into."
        note={
          <>
            Real 2026-27 salaries as of {readable(CONTRACT_YEARS_SOURCE.asOf)}, from{" "}
            <a href={CONTRACT_YEARS_SOURCE.url} className="underline">
              {CONTRACT_YEARS_SOURCE.name}
            </a>
            . We don&apos;t know which exceptions a team has already used or whether it&apos;s
            hard-capped, so it may have less room than this shows. Keeping your own player works
            differently:{" "}
            <Link href="/resign" className="underline">
              Can we keep him?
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
