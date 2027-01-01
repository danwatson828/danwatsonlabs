import type { Metadata } from "next";
import { StretchCheck } from "@/components/stretch-check";
import { DataNote } from "@/components/data-note";
import { PageHeader } from "@/components/page-header";
import { tradeTeams } from "@/lib/trade-teams";

export const metadata: Metadata = { title: "What does waiving him cost? · Front Office" };

export default async function WaivePage({ searchParams }: PageProps<"/waive">) {
  const { team } = await searchParams;
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <PageHeader
        context="Rules tool"
        title="What does waiving him cost?"
        lead={
          <>
            Let a player go and you still owe him, and it still counts against the cap. But you can
            spread the bill over more seasons so each one hurts less. Here&apos;s what that looks
            like, year by year.
          </>
        }
        note={
          <>
            Spreading it out is called the stretch provision (CBA Art. VII §7(d)(6)). <DataNote />
          </>
        }
      />
      <StretchCheck
        teams={tradeTeams()}
        initialTeam={typeof team === "string" ? team : undefined}
      />
    </div>
  );
}
