import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SigningCheck } from "@/components/signing-check";
import { CONTRACTS_SOURCE, tradeTeams } from "@/lib/rosters";

export const metadata: Metadata = { title: "Can we sign him? · NBA Front Office Hub" };

export default async function SignPage({ searchParams }: PageProps<"/sign">) {
  const { team } = await searchParams;
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="Can we sign him?"
        lead="Pick a team and an offer. See which exception it fits, and what it does to the team's hard cap."
        note={
          <>
            Real 2026-27 rosters as of {CONTRACTS_SOURCE.asOf} (source:{" "}
            <a href={CONTRACTS_SOURCE.url} className="underline">
              {CONTRACTS_SOURCE.name}
            </a>
            ). The data doesn&apos;t say which exceptions a team has already used, whether it&apos;s
            hard-capped, or its cap holds and dead money, so a team may have less room than shown.
            Re-signing a team&apos;s own player uses Bird rights instead:{" "}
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
