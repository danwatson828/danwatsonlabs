"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { KEY_DATES_2026_27, LEAGUE_2026_27 as L, daysBetween, upcoming } from "@dwl/cba-rules";
import { daysLabel, useToday } from "@/components/countdown";
import { LEAGUE, TEAM_TABS, TOOLS } from "@/lib/nav";
import { fullName, NBA_TEAMS } from "@/lib/nba-teams";

/**
 * Team-first navigation: pick your team once, then everything about it is one click away.
 * League views next, then the single-rule calculators, folded away.
 */

const STORE = "fo-team";
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};
const m = (n: number) => `$${(n / 1_000_000).toFixed(1)}M`;

export function Sidebar({ today: dataToday }: { today: string }) {
  const path = usePathname();
  const router = useRouter();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const onTeam = path.match(/^\/team\/([A-Z]{3})/)?.[1];
  const saved = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORE),
    () => null,
  );
  const team = onTeam ?? saved ?? "";
  const today = useToday(dataToday);
  const next = upcoming(KEY_DATES_2026_27, today).slice(0, 3);

  useEffect(() => {
    if (onTeam && localStorage.getItem(STORE) !== onTeam) {
      localStorage.setItem(STORE, onTeam);
      window.dispatchEvent(new StorageEvent("storage", { key: STORE }));
    }
  }, [onTeam]);

  const link = (href: string, label: string, current = path === href) => (
    <Link
      key={href + label}
      href={href}
      aria-current={current ? "page" : undefined}
      className="block rounded px-2.5 py-2 text-link text-body hover:bg-slot-stripe md:py-1 hover:text-ink aria-[current=page]:bg-background aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:shadow-[inset_2px_0_0_var(--court)]"
    >
      {label}
    </Link>
  );
  const toolOpen = TOOLS.some((t) => t.href === path);

  // Phone: a tab bar along the bottom, the team's tabs when a team is open (or chosen), the
  // league's otherwise, and More for the rest, which opens this sidebar as a sheet.
  const tabs = onTeam
    ? TEAM_TABS.filter((t) => t.seg !== "/calendar").map((t) => ({
        href: `/team/${onTeam}${t.seg}`,
        label: t.short,
      }))
    : [
        ...LEAGUE.filter((l) => ["/", "/draft", "/calendar", "/players"].includes(l.href)).map(
          (l) => ({ href: l.href, label: l.short }),
        ),
        ...(team ? [{ href: `/team/${team}`, label: team }] : []),
      ];

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setOpenOn(null)}
          className="fixed inset-0 z-30 bg-ink/30 md:hidden"
        />
      )}
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={path === t.href ? "page" : undefined}
            className="flex h-14 flex-1 flex-col items-center justify-center border-t-2 border-transparent text-footer font-semibold text-muted-foreground aria-[current=page]:border-court aria-[current=page]:text-ink"
          >
            {t.label}
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpenOn(open ? null : path)}
          className="flex h-14 flex-1 flex-col items-center justify-center border-t-2 border-transparent text-footer font-semibold text-muted-foreground aria-expanded:border-court aria-expanded:text-ink"
        >
          {open ? "Close" : "More"}
        </button>
      </nav>
      <aside
        id="sidebar"
        className={`${open ? "block" : "hidden"} bg-slot max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-md:z-40 max-md:max-h-[78dvh] max-md:overflow-y-auto max-md:rounded-t-lg max-md:border-t max-md:shadow-2xl md:sticky md:top-0 md:block md:h-dvh md:w-56 md:shrink-0 md:overflow-y-auto md:border-r`}
      >
        <div className="flex flex-col gap-5 px-2.5 py-4">
          <div className="hidden px-2.5 md:block">
            <Wordmark />
          </div>

          <div className="flex flex-col gap-1.5 px-2.5">
            <label htmlFor="team-switch" className="label">
              Your team
            </label>
            <select
              id="team-switch"
              value={team}
              onChange={(e) => e.target.value && router.push(`/team/${e.target.value}`)}
              className="rounded border bg-background px-2 py-1.5 text-link font-semibold text-ink"
            >
              <option value="">Choose a team</option>
              {NBA_TEAMS.toSorted((a, b) => a.city.localeCompare(b.city)).map((t) => (
                <option key={t.code} value={t.code}>
                  {fullName(t)}
                </option>
              ))}
            </select>
          </div>

          {next.length > 0 && (
            <Link
              href={team ? `/team/${team}/calendar` : "/calendar"}
              className="mx-2.5 flex flex-col gap-1 rounded border bg-background px-2.5 py-2 hover:border-ink"
            >
              <span className="label">Next up</span>
              {next.map((d) => {
                const n = daysBetween(today, d.date);
                return (
                  <span
                    key={d.id}
                    className="flex items-baseline justify-between gap-2 text-footer"
                  >
                    <span className="truncate text-ink">{d.label}</span>
                    <span
                      className={`shrink-0 tabular-nums ${d.id === "deadline" ? "font-semibold text-ink" : "text-muted-foreground"}`}
                    >
                      {n <= 0 && d.end ? "now" : daysLabel(n)}
                    </span>
                  </span>
                );
              })}
            </Link>
          )}

          <nav aria-label="Main" className="flex flex-col gap-4">
            {team && (
              <div className="flex flex-col gap-px">
                <h2 className="label px-2.5 pb-1">{team}</h2>
                {TEAM_TABS.map((t) => {
                  const href = `/team/${team}${t.seg}`;
                  return link(href, t.label, path === href);
                })}
              </div>
            )}
            <div className="flex flex-col gap-px">
              <h2 className="label px-2.5 pb-1">League</h2>
              {LEAGUE.map((l) => link(l.href, l.label))}
            </div>
            <details open={toolOpen} className="group flex flex-col gap-px">
              <summary className="label cursor-pointer list-none px-2.5 pb-1 hover:text-ink">
                Rules tools <span className="group-open:hidden">+</span>
                <span className="hidden group-open:inline">−</span>
              </summary>
              {TOOLS.map((l) =>
                link(team ? `${l.href}?team=${team}` : l.href, l.label, path === l.href),
              )}
            </details>
          </nav>

          <div className="mx-2.5 border-t pt-3 text-footer">
            <p className="label pb-1.5">{L.season} lines</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              {(
                [
                  ["Cap", L.salaryCap],
                  ["Tax", L.taxLevel],
                  ["1st apron", L.firstApron],
                  ["2nd apron", L.secondApron],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right tabular-nums text-ink">{m(v)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </aside>
    </>
  );
}

function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2">
      <span aria-hidden className="size-2.5 rounded-full bg-court" />
      <span className="text-blurb font-semibold tracking-tight text-ink">Front Office</span>
    </Link>
  );
}
