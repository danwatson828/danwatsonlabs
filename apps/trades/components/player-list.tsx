"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { PlayerRow } from "@/lib/players";

const one = (n: number) => n.toFixed(1);
const PAGE = 50;

export function PlayerList({ rows }: { rows: PlayerRow[] }) {
  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  const [shown, setShown] = useState(PAGE);
  const teams = useMemo(() => [...new Set(rows.map((r) => r.team).filter(Boolean))].sort(), [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) => (!needle || r.name.toLowerCase().includes(needle)) && (!team || r.team === team),
    );
  }, [rows, q, team]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setShown(PAGE);
          }}
          placeholder="Find a player"
          aria-label="Find a player"
          className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-ink"
        />
        <select
          value={team}
          onChange={(e) => {
            setTeam(e.target.value);
            setShown(PAGE);
          }}
          aria-label="Team"
          className="rounded-md border bg-background px-3 py-2 text-ink"
        >
          <option value="">All teams</option>
          {teams.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <p className="text-footer text-muted-foreground" aria-live="polite">
        {filtered.length} players
      </p>

      <ol className="flex flex-col divide-y rounded-lg border">
        {filtered.slice(0, shown).map((r) => {
          const change = r.last === undefined ? undefined : r.gameScore - r.last;
          return (
            <li key={r.id} className="flex flex-col gap-1 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-ink">
                  <span className="mr-2 tabular-nums text-muted-foreground">{r.rank}</span>
                  <Link
                    href={`/player/${r.id}`}
                    className="font-semibold underline-offset-2 hover:underline"
                  >
                    {r.name}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    {r.position} · {r.team || "no team"}
                    {r.age !== undefined && ` · age ${r.age}`}
                  </span>
                </span>
                <span className="text-right">
                  <span className="text-heading font-semibold tabular-nums text-ink">
                    {one(r.gameScore)}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-footer text-muted-foreground">
                <span className="tabular-nums">
                  {one(r.pts)} pts · {one(r.reb)} reb · {one(r.ast)} ast · {one(r.mpg)} min
                </span>
                <span className="tabular-nums">
                  likely {one(r.low)}–{one(r.high)}
                  {change !== undefined && (
                    <>
                      {" · "}
                      <span className={change >= 0 ? "text-accent" : "text-low"}>
                        {change >= 0 ? "+" : "−"}
                        {one(Math.abs(change))} vs last season
                      </span>
                    </>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      {filtered.length > shown && (
        <button
          type="button"
          onClick={() => setShown((s) => s + PAGE)}
          className="self-start rounded-md border px-4 py-2 text-link text-ink hover:bg-muted"
        >
          Show {Math.min(PAGE, filtered.length - shown)} more
        </button>
      )}
    </div>
  );
}
