"use client";

import Link from "next/link";
import { useState } from "react";
import { RangeBar } from "@/components/coaches/range-bar";
import { Badge } from "@/components/games/games";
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
  const max = Math.max(...list.flatMap((r) => [-r.low, r.high]));
  const all = season === "all";
  return (
    <section aria-labelledby="list" className="mt-8 max-w-3xl">
      <h2 id="list" className="sr-only">
        Every team
      </h2>
      <div className="flex items-end gap-3">
        <label className="flex-1 space-y-1 md:max-w-60">
          <span>Season</span>
          <select
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            className="h-12 w-full rounded-lg bg-slot px-3 font-semibold text-ink"
          >
            <option value="all">All seasons</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setUp(!up)}
          className="h-12 rounded-lg bg-slot px-3 font-semibold text-ink hover:bg-slot-stripe"
        >
          {up ? "Lowest first" : "Highest first"}
        </button>
      </div>
      <table className="mt-4 w-full table-fixed text-left tabular-nums">
        <thead className="border-b align-bottom text-sm text-muted-foreground">
          <tr>
            {ranks && (
              <th scope="col" className="w-16 py-2 font-medium">
                Rank range
              </th>
            )}
            <th scope="col" className="py-2 font-medium">
              Team
            </th>
            <th scope="col" className="w-32 py-2 pl-3 font-medium md:w-52">
              Decisions
              <span className="block font-normal">{all ? "points a season" : "points"}</span>
            </th>
            <th scope="col" className="hidden w-32 py-2 pl-3 font-medium md:table-cell">
              Clear calls matched
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.team} className="border-b align-top">
              {ranks && (
                <td className="py-3 text-muted-foreground">
                  {r.rank_low}–{r.rank_high}
                </td>
              )}
              <th scope="row" className="py-3 font-normal">
                <Link
                  href={`/teams/${r.team}`}
                  prefetch={false}
                  className="group flex min-h-11 flex-wrap items-center gap-x-2 text-ink"
                >
                  <Badge club={r.team} />
                  <span className="font-display text-lg leading-tight font-semibold underline decoration-slot-border underline-offset-4 group-hover:decoration-accent">
                    {r.name}
                  </span>
                </Link>
                <span className="block text-sm text-muted-foreground">
                  {all ? record(r) : `${r.coaches.join(", ")} · ${record(r)}`}
                </span>
              </th>
              <td className="py-3 pl-3">
                <span className="font-semibold text-ink">{signed(r.score)}</span>
                <RangeBar value={r.score} low={r.low} high={r.high} max={max} />
                <span className="block text-sm text-muted-foreground">
                  {between(r.low, r.high)}
                </span>
              </td>
              <td className="hidden py-3 pl-3 md:table-cell">
                <span className="font-semibold text-ink">{share(r.clear_right, r.clear)}</span>
                <span className="block text-sm text-muted-foreground">of {r.clear}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
