"use client";

import { useMemo, useState } from "react";
import { PlayerTable } from "@/components/player-table";
import type { PlayerCard } from "@/lib/league";

const POS = ["G", "F", "C"];
const WINDOW = [
  { v: "", label: "Any window" },
  { v: "now", label: "Peak now" },
  { v: "later", label: "Peaks later" },
  { v: "negative", label: "Paid over value" },
];

/** Every player with a projection or a rookie season under way, filterable. Rows open the player panel. */
export function PlayersBrowser({ players, teams }: { players: PlayerCard[]; teams: string[] }) {
  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  const [pos, setPos] = useState("");
  const [win, setWin] = useState("");
  const [maxAge, setMaxAge] = useState("");

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return players.filter(
      (p) =>
        (!needle || p.name.toLowerCase().includes(needle)) &&
        (!team || p.team === team) &&
        (!pos || p.pos.includes(pos)) &&
        (!win || p.window?.verdict === win) &&
        (!maxAge || (p.age ?? 99) <= Number(maxAge)),
    );
  }, [players, q, team, pos, win, maxAge]);

  const input = "rounded border bg-background px-2 py-1 text-link text-ink";
  return (
    <section className="panel">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter by name"
          aria-label="Filter by name"
          className={`${input} w-40`}
        />
        <select
          value={team}
          onChange={(e) => setTeam(e.target.value)}
          aria-label="Team"
          className={input}
        >
          <option value="">All teams</option>
          {teams.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <div className="flex gap-1" role="group" aria-label="Position">
          {["", ...POS].map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={pos === p}
              onClick={() => setPos(p)}
              className="chip border-border text-muted-foreground aria-pressed:border-ink/40 aria-pressed:text-ink"
            >
              {p || "All"}
            </button>
          ))}
        </div>
        <select
          value={win}
          onChange={(e) => setWin(e.target.value)}
          aria-label="Trade window"
          className={input}
        >
          {WINDOW.map((w) => (
            <option key={w.v} value={w.v}>
              {w.label}
            </option>
          ))}
        </select>
        <select
          value={maxAge}
          onChange={(e) => setMaxAge(e.target.value)}
          aria-label="Age"
          className={input}
        >
          <option value="">Any age</option>
          {[23, 25, 28, 31].map((a) => (
            <option key={a} value={a}>
              {a} or younger
            </option>
          ))}
        </select>
        <span className="ml-auto text-footer tabular-nums text-muted-foreground">
          {rows.length} players
        </span>
      </div>
      <PlayerTable
        players={rows}
        limit={60}
        cols={[
          "now",
          "impact",
          "team",
          "pos",
          "age",
          "gs",
          "last",
          "pts",
          "reb",
          "ast",
          "mpg",
          "salary",
          "worth",
          "surplus",
          "window",
        ]}
      />
    </section>
  );
}
