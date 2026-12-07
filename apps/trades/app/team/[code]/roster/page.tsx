import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlayerTable } from "@/components/player-table";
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
    <Workspace rail={<TeamRail v={v} />}>
      <Panel
        title={`Under contract · ${live.length}`}
        action={
          <span className="text-footer text-muted-foreground">
            Click a player for the contract and projection · hover a header for what it means
          </span>
        }
      >
        <PlayerTable
          players={live}
          initialSort="salary"
          cols={[
            "pos",
            "age",
            "gs",
            "rank",
            "pts",
            "reb",
            "ast",
            "salary",
            "worth",
            "surplus",
            "thru",
            "next",
            "window",
          ]}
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
