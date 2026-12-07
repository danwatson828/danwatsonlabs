"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { PlayerCard } from "@/lib/league";
import { m1, one, SeasonTag, signed, WindowChip } from "@/components/ui";

/**
 * Click a player anywhere and he opens here, on the right, without leaving the page. An
 * optional action (like "Add to trade") comes from whoever opened it.
 */

interface Action {
  label: string;
  run: (p: PlayerCard) => void;
}
interface Ctx {
  open: (p: PlayerCard, action?: Action) => void;
}
const DrawerCtx = createContext<Ctx>({ open: () => {} });
export const usePlayerDrawer = () => useContext(DrawerCtx);

export function PlayerDrawerProvider({
  seasons,
  children,
}: {
  seasons: string[];
  children: React.ReactNode;
}) {
  const [state, setState] = useState<{ p: PlayerCard; action?: Action } | null>(null);
  const open = useCallback((p: PlayerCard, action?: Action) => setState({ p, action }), []);
  const close = () => setState(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setState(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <DrawerCtx.Provider value={{ open }}>
      {children}
      {state && (
        <>
          <div className="fixed inset-0 z-40 bg-ink/10 lg:hidden" onClick={close} aria-hidden />
          <aside
            role="dialog"
            aria-label={state.p.name}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col overflow-y-auto border-l bg-panel shadow-xl"
          >
            <Drawer p={state.p} seasons={seasons} action={state.action} onClose={close} />
          </aside>
        </>
      )}
    </DrawerCtx.Provider>
  );
}

function Drawer({
  p,
  seasons,
  action,
  onClose,
}: {
  p: PlayerCard;
  seasons: string[];
  action?: Action;
  onClose: () => void;
}) {
  const now = p.worth?.[0];
  const gap = now !== undefined && p.salary ? now - p.salary : undefined;
  return (
    <>
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-footer text-muted-foreground">
            {[
              p.team && (
                <Link key="t" href={`/team/${p.team}`} className="underline">
                  {p.team}
                </Link>
              ),
              p.pos,
              p.age && `age ${p.age}`,
            ]
              .filter(Boolean)
              .map((x, i) => (
                <span key={i}>
                  {i > 0 && " · "}
                  {x}
                </span>
              ))}
          </p>
          <h2 className="truncate text-lead font-semibold text-ink">{p.name}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded border px-2 py-0.5 text-link text-muted-foreground hover:text-ink"
        >
          Esc
        </button>
      </header>

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-b px-4 py-3">
        <Mini
          label="Projection"
          value={one(p.gs)}
          sub={p.gs !== undefined ? `${one(p.low)}–${one(p.high)} likely` : "No NBA minutes yet"}
        />
        <Mini
          label="League rank"
          value={p.rank ? `#${p.rank}` : "–"}
          sub={p.last !== undefined ? `Last season ${one(p.last)}` : undefined}
        />
        <Mini label="Paid 26-27" value={p.salary ? m1(p.salary) : "–"} />
        <Mini
          label="Worth 26-27"
          value={now !== undefined ? m1(now) : "–"}
          sub={gap !== undefined ? `${signed(gap)} vs pay` : undefined}
          tone={gap !== undefined && gap < 0 ? "low" : undefined}
        />
      </div>

      {p.years.length > 0 && (
        <div className="border-b px-4 py-3">
          <p className="label pb-1.5">Contract vs worth</p>
          <table className="dt">
            <thead>
              <tr>
                <th>Season</th>
                <th className="num">Paid</th>
                <th className="num">Worth</th>
              </tr>
            </thead>
            <tbody>
              {seasons.map((s, i) => {
                const c = p.years.find((y) => y.season === s);
                const w = p.worth?.[i];
                if (!c && !(p.freeAgency?.season === s)) return null;
                return (
                  <tr key={s}>
                    <td className="whitespace-nowrap">{s}</td>
                    <td className="num">
                      {c ? m1(c.salary) : p.freeAgency?.type}
                      {c && <SeasonTag status={c.status} />}
                    </td>
                    <td className={`num ${c && w !== undefined && w < c.salary ? "text-low" : ""}`}>
                      {w !== undefined ? m1(w) : "–"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {p.surplus !== undefined && (
            <p className="pt-2 text-footer">
              Over the deal:{" "}
              <strong className={p.surplus < 0 ? "text-low" : "text-accent"}>
                {signed(p.surplus)}
              </strong>{" "}
              worth vs pay.
            </p>
          )}
        </div>
      )}

      {p.window && (
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <p className="label">Trade window</p>
            <p className="text-footer text-muted-foreground">
              {p.window.verdict === "negative"
                ? `Costs a partner value at every point; cheapest to move in ${p.window.peak}.`
                : `${m1(p.window.now)} of surplus left now; most at the start of ${p.window.peak}.`}
            </p>
          </div>
          <WindowChip verdict={p.window.verdict} peak={p.window.peak} />
        </div>
      )}

      {p.gs !== undefined && (
        <div className="border-b px-4 py-3 text-footer text-muted-foreground">
          Projected {one(p.pts)} pts · {one(p.reb)} reb · {one(p.ast)} ast in {one(p.mpg)} min
        </div>
      )}

      <div className="flex flex-wrap gap-2 px-4 py-3">
        {action && (
          <button
            type="button"
            onClick={() => {
              action.run(p);
              onClose();
            }}
            className="rounded bg-accent px-3 py-1.5 text-link font-semibold text-accent-foreground"
          >
            {action.label}
          </button>
        )}
        {p.id && (
          <Link
            href={`/player/${p.id}`}
            className="rounded border px-3 py-1.5 text-link font-semibold text-ink hover:bg-slot"
          >
            Full profile →
          </Link>
        )}
      </div>
    </>
  );
}

function Mini({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "low";
}) {
  return (
    <div className="flex flex-col">
      <span className="label">{label}</span>
      <span
        className={`text-lead font-semibold tabular-nums ${tone === "low" ? "text-low" : "text-ink"}`}
      >
        {value}
      </span>
      {sub && <span className="text-footer text-muted-foreground">{sub}</span>}
    </div>
  );
}
