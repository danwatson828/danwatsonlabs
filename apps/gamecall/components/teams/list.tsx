"use client";

import Link from "next/link";
import { useState } from "react";
import { Choose } from "@/components/choose";
import { Curve, scaleOf } from "@/components/coaches/curve";
import { Badge } from "@/components/games/badge";
import { Strip } from "@/components/page";
import { between, record, share, signed } from "@/lib/coach-text";
import type { TeamRecord } from "@/lib/trends";

type Shown =
  | "score" | "low" | "high" | "rank_low" | "rank_high" | "clear" | "clear_right"
  | "wins" | "losses" | "draws"; // prettier-ignore
export interface Row extends Pick<TeamRecord, Shown> {
  team: string;
  name: string;
  season: number | "all";
  coaches: string[];
}

/** Every team, best first, for all seasons or one. */
export function TeamList({ rows, ranks }: { rows: Row[]; ranks: boolean }) {
  const [season, setSeason] = useState("all");
  const [up, setUp] = useState(false);
  const years = [...new Set(rows.flatMap((r) => (r.season === "all" ? [] : [r.season])))].sort(
    (a, b) => b - a,
  );
  const list = rows
    .filter((r) => String(r.season) === season)
    .sort((a, b) => (up ? a.score - b.score : b.score - a.score));
  const scale = scaleOf(list);
  const all = season === "all";
  return (
    <section aria-labelledby="list">
      <h2 id="list" className="sr-only">
        Every team
      </h2>
      <Strip>
        <Choose
          label="Season"
          value={season}
          text={all ? "All seasons" : season}
          options={[
            ["all", "All seasons"],
            ...years.map((y): [string, string] => [`${y}`, `${y}`]),
          ]}
          onChange={setSeason}
          className="min-h-12 font-bold"
        />
        <button
          type="button"
          onClick={() => setUp(!up)}
          className="min-h-12 font-semibold underline underline-offset-4"
        >
          {up ? "Lowest first" : "Highest first"}
        </button>
      </Strip>
      <table className="mt-2 w-full table-fixed text-left tabular-nums">
        <thead className="border-b-2 border-ink align-bottom text-sm text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 font-normal">
              Team
            </th>
            <td className="w-27 py-2 pl-2 md:w-64">How sure the model is</td>
            <th scope="col" className="w-18 py-2 pl-2 text-right font-normal md:w-32">
              {all ? "Points a season" : "Points"}
            </th>
            <th scope="col" className="hidden w-32 py-2 pl-2 text-right font-normal md:table-cell">
              Clear calls right
            </th>
            <th scope="col" className="hidden w-32 py-2 pl-2 text-right font-normal md:table-cell">
              Record
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.team} className="border-b">
              <th scope="row" className="py-2 font-normal">
                <Link
                  href={`/teams/${r.team}`}
                  prefetch={false}
                  className="group flex min-h-11 items-center gap-x-2.5 text-ink"
                >
                  <Badge club={r.team} />
                  <span className="min-w-0">
                    <span className="block text-[1.0625rem] leading-tight font-bold underline decoration-slot-border underline-offset-4 group-hover:decoration-accent">
                      {r.name}
                    </span>
                    {!all && (
                      <span className="mt-1 block text-sm leading-tight text-muted-foreground">
                        {r.coaches.join(", ")}
                      </span>
                    )}
                  </span>
                </Link>
              </th>
              <td className="py-2 pl-2">
                <Curve value={r.score} low={r.low} high={r.high} scale={scale} />
                <span className="sr-only">90% range {between(r.low, r.high)}</span>
              </td>
              <td className="py-2 pl-2 text-right">
                <span className="text-lg font-bold text-ink">{signed(r.score)}</span>
                {ranks && (
                  <span className="block text-sm whitespace-nowrap text-muted-foreground">
                    <span className="sr-only">Plausible ranks </span>
                    {r.rank_low}–{r.rank_high}
                  </span>
                )}
              </td>
              <td className="hidden py-2 pl-2 text-right md:table-cell">
                <span className="text-lg font-bold text-ink">{share(r.clear_right, r.clear)}</span>
                <span className="block text-sm text-muted-foreground">of {r.clear}</span>
              </td>
              <td className="hidden py-2 pl-2 text-right text-lg font-bold text-ink md:table-cell">
                {record(r)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
        100 points is one win. The black line is the league&apos;s usual choices, and the darker
        part of each curve is the 90% range.
        {ranks && " Under each score is the span of ranks a team could plausibly hold."}
      </p>
    </section>
  );
}
