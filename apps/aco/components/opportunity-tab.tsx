"use client";

import Link from "next/link";
import type { Mine, Row } from "@/lib/performance";
import type { Year } from "@/lib/types";
import { Opportunity, type OpportunityProps } from "./opportunity";
import { useStandings } from "./use-standings";

const BASIS_NAMES = {
  contract: "similar contracts",
  patients: "similar patients",
  modeled: "adjusted rates",
};

/** The levers, set against the peers the reader chose on the Peers tab. */
export function OpportunityTab({
  id,
  year,
  rows,
  mine,
  ...scenario
}: Omit<OpportunityProps, "standings" | "peerCount"> & {
  id: string;
  year: Year;
  rows: Row[];
  mine: Mine;
}) {
  const { query, view, peers, standings } = useStandings(id, rows, mine);
  const kept = query.toString();
  return (
    <>
      <p className="max-w-3xl text-lead">
        Which levers would raise this ACO&apos;s savings, what each is worth once the program&apos;s
        payment rules take their cut, and whether the work to move them would pay for itself.
      </p>
      <p className="mt-3 text-sm text-muted-foreground">
        Targets come from {peers.length} peers matched on {BASIS_NAMES[view.basis]}.{" "}
        <Link
          href={`/aco/${id}/${year}/peers${kept && `?${kept}`}`}
          className="font-semibold text-accent underline-offset-4 hover:underline"
        >
          Change the peers
        </Link>
      </p>
      <Opportunity {...scenario} standings={standings} peerCount={peers.length} />
    </>
  );
}
