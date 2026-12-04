"use client";

import { useMemo } from "react";
import {
  METRICS,
  peersOn,
  standing,
  type Basis,
  type MetricKey,
  type Mine,
  type Row,
  type Standing,
} from "@/lib/performance";
import { parseView } from "@/lib/view";
import { useQuery } from "./use-query";

/**
 * The peers chosen in the address and where the ACO stands among them on every measure. Shared by
 * the Peers and Opportunity tabs, so targets come from the same peers the reader picked.
 */
export function useStandings(id: string, rows: Row[], mine: Mine) {
  const me = rows.find((r) => r.id === id)!;
  const [query, update] = useQuery();
  const available = useMemo<Record<Basis, boolean>>(
    () => ({
      contract: true,
      patients: mine.similar !== null,
      modeled: Object.values(me.expected).some((v) => v !== null),
    }),
    [me, mine],
  );
  const view = useMemo(() => parseView(query, available), [query, available]);
  const peers = useMemo(
    () => peersOn(view.basis, me, rows, view.criteria, mine),
    [view, me, rows, mine],
  );
  const standings = useMemo(
    () =>
      Object.fromEntries(
        METRICS.map((m) => [m.key, standing(me, peers, m, view.basis === "modeled", mine)]),
      ) as Record<MetricKey, Standing | null>,
    [me, peers, view.basis, mine],
  );
  return { me, query, update, available, view, peers, standings };
}
