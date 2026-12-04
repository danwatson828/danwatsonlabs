"use client";

import { percent } from "@/lib/format";
import { acoHref } from "@/lib/routes";
import type { Year } from "@/lib/types";
import { Swarm, type Dot } from "./swarm";

const MARKS = [
  { value: -0.05, label: "−5%" },
  { value: 0, label: "On target", main: true },
  { value: 0.05, label: "5%" },
  { value: 0.1, label: "10%" },
  { value: 0.15, label: "15%" },
];

/** Every ACO's savings rate as a dot. Hover for a name, click to open its profile. */
export function RateSwarm({
  dots,
  year,
  label,
  height = 250,
}: {
  dots: Dot[];
  year: Year;
  label: string;
  height?: number;
}) {
  return (
    <Swarm
      dots={dots}
      format={(n) => percent(n)}
      marks={MARKS}
      better="higher"
      href={(id) => acoHref(id, year)}
      label={label}
      height={height}
    />
  );
}
