"use client";
/** Find a player: one box for players and teams, plus era, position, team and legends filters. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { IndexEntry } from "@dwl/gameto11-engine";
import { franchises } from "@/lib/data";
import { ERAS, type EraId } from "@/lib/eras";
import { positionLabel, yearsLabel } from "@/lib/format";
import { searchPlayers, surprise, type Filters, type TeamRow } from "@/lib/search";
import { CONFIDENCE_LABEL } from "@/lib/data-note";

export function Picker({
  title,
  index,
  teams,
  other,
  onPick,
  onClose,
}: {
  title: string;
  index: readonly IndexEntry[];
  teams: readonly TeamRow[];
  other?: string;
  onPick: (e: IndexEntry) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<Filters>({});
  const input = useRef<HTMLInputElement>(null);
  const teamList = useMemo(() => franchises(teams), [teams]);
  const results = useMemo(() => searchPlayers(index, teams, q, f, 40), [index, teams, q, f]);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const set = (patch: Partial<Filters>) => setF((cur) => ({ ...cur, ...patch }));
  const select = "rounded-full border-2 border-ink bg-panel px-2 py-1 text-sm font-bold text-ink";

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-ink/40 sm:items-start sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="picker-title"
        className="cel flex w-full max-w-xl flex-col overflow-hidden rounded-none sm:max-h-[85dvh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 bg-board px-4 py-3">
          <h2 id="picker-title" className="font-display text-heading text-board-text">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1 text-sm font-bold text-board-muted hover:text-board-text"
          >
            Close
          </button>
        </div>
        <div className="space-y-2 border-b-2 border-ink p-3">
          <label className="sr-only" htmlFor="player-search">
            Search players or teams
          </label>
          <input
            id="player-search"
            ref={input}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="A player or a team: Jordan, Celtics…"
            autoComplete="off"
            className="w-full rounded-xl border-2 border-ink bg-panel px-3 py-2.5 text-base font-semibold text-ink placeholder:text-subtle focus:outline-none focus:ring-4 focus:ring-accent/30"
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Era"
              className={select}
              value={f.era ?? ""}
              onChange={(e) => set({ era: (e.target.value || undefined) as EraId | undefined })}
            >
              <option value="">Any era</option>
              {ERAS.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Position"
              className={select}
              value={f.position ?? ""}
              onChange={(e) =>
                set({ position: (e.target.value || undefined) as Filters["position"] })
              }
            >
              <option value="">Any position</option>
              <option value="G">Guards</option>
              <option value="F">Forwards</option>
              <option value="C">Centers</option>
            </select>
            <select
              aria-label="Team"
              className={`${select} max-w-44`}
              value={f.team ?? ""}
              onChange={(e) => set({ team: e.target.value || undefined })}
            >
              <option value="">Any team</option>
              {teamList.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-pressed={!!f.legends}
              onClick={() => set({ legends: !f.legends })}
              className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-bold ${f.legends ? "bg-pop text-ink" : "bg-panel text-ink"}`}
            >
              ★ Legends
            </button>
            <button
              type="button"
              onClick={() => {
                const p = surprise(index, f, Math.random, other);
                if (p) onPick(p);
              }}
              className="rounded-full border-2 border-ink bg-hot px-3 py-1 text-sm font-extrabold text-ink shadow-[2px_2px_0_var(--ink)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
            >
              🎲 Surprise me
            </button>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {results.length ? `${results.length} players shown` : "No players found"}
        </p>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {results.map((p) => (
            <li key={p.slug}>
              <button
                type="button"
                onClick={() => onPick(p)}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-slot focus-visible:bg-slot"
              >
                <span className="min-w-0">
                  <span className="block truncate font-bold text-ink">
                    {p.featured && (
                      <span aria-label="Legend" className="mr-1 text-hot">
                        ★
                      </span>
                    )}
                    {p.name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {yearsLabel(p.years)} · {positionLabel(p.position)} · {p.teams.join(", ")}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-subtle">
                  {CONFIDENCE_LABEL[p.confidence].replace("Data: ", "")}
                </span>
              </button>
            </li>
          ))}
          {!results.length && (
            <li className="px-3 py-6 text-center text-sm">
              Nobody by that name. Try a last name or a team.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
