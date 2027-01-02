"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { PlayerCard } from "@/lib/league";
import { DEFINE, RangeStrip } from "@/components/range-strip";
import { TeamMark } from "@/components/team-mark";
import { m1, one, plus, SeasonTag, signed, WindowChip } from "@/components/ui";
import { Th, Tip } from "@/components/tip";
import { SKILL_LABEL } from "@/lib/fit-player";
import type { FitSummary } from "@/lib/team-fit";

/**
 * Click a player anywhere and he opens here, on the right, without leaving the page. An
 * optional action (like "Add to the deal") comes from whoever opened it. The panel belongs to
 * the page it was opened on: going anywhere else closes it.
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
  dist,
  children,
}: {
  seasons: string[];
  /** Every projected Game Score, sorted, for the percentile strip. */
  dist: number[];
  children: React.ReactNode;
}) {
  const path = usePathname();
  const [raw, setState] = useState<{ p: PlayerCard; action?: Action; on: string } | null>(null);
  const state = raw && raw.on === path ? raw : null;
  const open = useCallback(
    (p: PlayerCard, action?: Action) => setState({ p, action, on: window.location.pathname }),
    [],
  );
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
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[22rem] flex-col overflow-y-auto border-l bg-panel shadow-xl"
          >
            <Drawer
              p={state.p}
              seasons={seasons}
              dist={dist}
              action={state.action}
              onClose={close}
            />
          </aside>
        </>
      )}
    </DrawerCtx.Provider>
  );
}

function Drawer({
  p,
  seasons,
  dist,
  action,
  onClose,
}: {
  p: PlayerCard;
  seasons: string[];
  dist: number[];
  action?: Action;
  onClose: () => void;
}) {
  const now = p.worth?.[0];
  const gap = now !== undefined && p.salary ? now - p.salary : undefined;
  return (
    <>
      <header className="flex items-start justify-between gap-3 border-b px-3 py-2.5">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-footer text-muted-foreground">
            {p.team && <TeamMark code={p.team} />}
            {[p.pos, p.age && `age ${p.age}`].filter(Boolean).join(" · ")}
          </p>
          <h2 className="truncate text-lead font-semibold text-ink">{p.name}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-sm border px-1.5 text-footer text-muted-foreground hover:text-ink"
        >
          Esc
        </button>
      </header>

      {p.gs !== undefined ? (
        <div className="flex flex-col gap-1.5 border-b px-3 py-2.5">
          <div className="flex items-baseline justify-between">
            <span className="label cursor-help" title={DEFINE.gs}>
              Projection, this season ⓘ
            </span>
            <span className="cursor-help text-footer text-muted-foreground" title={DEFINE.rank}>
              #{p.rank} by projection
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-stat font-semibold tabular-nums text-ink">{one(p.gs)}</span>
            <span className="cursor-help text-footer text-muted-foreground" title={DEFINE.range}>
              likely {one(p.low)}–{one(p.high)} · last season {one(p.last)}
            </span>
          </div>
          <RangeStrip value={p.gs} low={p.low} high={p.high} last={p.last} dist={dist} />
          <p className="text-[0.625rem] text-muted-foreground">
            Tick: projection · bar: likely range · ring: last season · grey: middle half of the
            league
          </p>
          {p.soFar && (
            <p className="text-footer text-ink">
              This season: {one(p.soFar.gs)} in {p.soFar.gp} games.{" "}
              <Tip term="currentGs">Current GS</Tip> <strong>{one(p.now)}</strong>
              {p.nowRank && `, #${p.nowRank} in the league`}
            </p>
          )}
          {p.impact && (
            <p className="text-footer text-ink">
              <Tip term="impact">Impact</Tip>: {plus(p.impact.off)} offense, {plus(p.impact.def)}{" "}
              defense
              {p.impact.rank && `. #${p.impact.rank}, against #${p.impact.gsRank} on Game Score`}.
            </p>
          )}
          <p className="text-footer text-muted-foreground">
            {one(p.pts)} pts · {one(p.reb)} reb · {one(p.ast)} ast in {one(p.mpg)} min, projected
          </p>
        </div>
      ) : (
        <p className="border-b px-3 py-2.5 text-footer text-muted-foreground">
          No projection yet: no NBA minutes in the last three seasons.
          {p.rookie &&
            ` He starts as a typical No. ${p.rookie.pick} pick: a ${one(p.rookie.gs)} Game Score.${p.soFar ? ` He's at ${one(p.soFar.gs)} in ${p.soFar.gp} games, which puts his current GS at ${one(p.now)}.` : ""} Players picked there have been worth about ${m1(p.rookie.value)} more than his rookie pay over four seasons.${p.rookie.valueNow === undefined ? "" : ` With his games so far, it's ${signed(p.rookie.valueNow)}.`}`}
        </p>
      )}

      <TeamValueRows key={p.key} id={p.key} />

      <div className="grid grid-cols-2 gap-x-4 border-b px-3 py-2.5">
        <Mini label="Paid 26-27" value={p.salary ? m1(p.salary) : "–"} />
        <Mini
          label="Worth 26-27"
          title={DEFINE.worth}
          value={now !== undefined ? m1(now) : "–"}
          sub={gap !== undefined ? `${signed(gap)} vs pay` : undefined}
          tone={gap !== undefined && gap < 0 ? "low" : undefined}
        />
      </div>

      {p.years.length > 0 && (
        <div className="border-b px-3 py-2.5">
          <p className="label pb-1">Contract vs worth</p>
          <table className="dt">
            <thead>
              <tr>
                <Th tip="Contract season.">Season</Th>
                <Th num tip="Salary that season.">
                  Paid
                </Th>
                <Th num term="worth">
                  Worth
                </Th>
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
            <p className="cursor-help pt-1.5 text-footer" title={DEFINE.surplus}>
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
        <div className="flex items-center justify-between gap-3 border-b px-3 py-2.5">
          <div>
            <p className="label">Trade window</p>
            <p className="text-footer text-muted-foreground">
              {p.window.verdict === "negative"
                ? `He's paid at least what his play is worth all the way through. It costs least to trade him in ${p.window.peak}.`
                : `His play is worth ${m1(p.window.now)} more than his pay from here on. That gap is biggest at the start of ${p.window.peak}.`}
            </p>
          </div>
          <WindowChip verdict={p.window.verdict} peak={p.window.peak} />
        </div>
      )}

      <div className="flex flex-wrap gap-2 px-3 py-2.5">
        {action && (
          <button
            type="button"
            onClick={() => {
              action.run(p);
              onClose();
            }}
            className="rounded-sm bg-accent px-2.5 py-1 text-link font-semibold text-accent-foreground"
          >
            {action.label}
          </button>
        )}
        {p.hasPage && (
          <Link
            href={`/player/${p.id}`}
            onClick={onClose}
            className="rounded-sm border px-2.5 py-1 text-link font-semibold text-ink hover:bg-slot"
          >
            Full profile →
          </Link>
        )}
      </div>
    </>
  );
}

let fitCache: Promise<Record<string, FitSummary>> | undefined;
/** Every player's value by team, loaded once, the first time a panel opens. */
const loadFit = () =>
  (fitCache ??= fetch("/fit")
    .then(async (r): Promise<Record<string, FitSummary>> => (r.ok ? await r.json() : {}))
    .catch((): Record<string, FitSummary> => {
      fitCache = undefined;
      return {};
    }));

/** Wins he adds to his team, and the three teams he'd add the most to. */
function TeamValueRows({ id }: { id: string }) {
  const [fit, setFit] = useState<FitSummary | null>(null);
  useEffect(() => {
    let on = true;
    void loadFit().then((all) => on && setFit(all[id] ?? null));
    return () => {
      on = false;
    };
  }, [id]);
  if (!fit) return null;
  return (
    <div className="border-b px-3 py-2.5">
      <p className="flex items-baseline justify-between pb-1">
        <Tip term="winsAdded">
          <span className="label">Wins added by team</span>
        </Tip>
        <span className="text-footer text-muted-foreground">over 82 games</span>
      </p>
      <ul className="flex flex-col gap-1.5 text-footer">
        {[fit.own, ...fit.others].map((t, i) => (
          <li key={t.code} className="grid grid-cols-[3rem_2rem_1fr] items-baseline gap-2">
            <span className="font-semibold text-ink">{t.code}</span>
            <span className="text-right font-semibold tabular-nums text-ink">{one(t.wins)}</span>
            <span className="text-muted-foreground">
              {t.role}
              {t.met.length > 0 && (
                <span className="block text-accent">
                  {i === 0 ? "Covers a need" : "Fills a need"}:{" "}
                  {t.met.map((k) => SKILL_LABEL[k].short.toLowerCase()).join(", ")}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Mini({
  label,
  value,
  sub,
  tone,
  title,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "low";
  title?: string;
}) {
  return (
    <div className="flex flex-col" title={title}>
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
