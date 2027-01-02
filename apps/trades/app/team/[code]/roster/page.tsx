import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlayerTable } from "@/components/player-table";
import { RosterRoles, TeamSkills } from "@/components/roster-fit";
import { TeamRail, Workspace } from "@/components/team-rail";
import { Panel } from "@/components/ui";
import { teamView } from "@/lib/team-view";

export async function generateMetadata({
  params,
}: PageProps<"/team/[code]/roster">): Promise<Metadata> {
  const v = teamView((await params).code);
  return { title: v ? `${v.summary.name} roster · Front Office` : "Team not found" };
}

export default async function RosterTab({ params }: PageProps<"/team/[code]/roster">) {
  const v = teamView((await params).code);
  if (!v) notFound();
  const live = v.cards.filter((c) => !c.dead);
  const dead = v.cards.filter((c) => c.dead);
  return (
    <Workspace
      rail={
        <>
          <TeamSkills code={v.summary.code} cards={live} />
          <TeamRail v={v} />
        </>
      }
    >
      <RosterRoles code={v.summary.code} cards={live} />
      <Panel
        title={`Contracts · ${live.length} players`}
        action={
          <span className="text-footer text-muted-foreground">
            Tap a player for his contract, stats and projection
          </span>
        }
      >
        <PlayerTable
          players={live}
          initialSort="salary"
          cols={["now", "impact", "salary", "worth", "surplus", "next", "age", "pos"]}
        />
      </Panel>
      {dead.length > 0 && (
        <Panel title={`Dead money · ${dead.length}`}>
          <PlayerTable players={dead} initialSort="salary" cols={["salary"]} />
        </Panel>
      )}
    </Workspace>
  );
}
