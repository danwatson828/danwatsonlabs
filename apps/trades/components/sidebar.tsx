"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { KEY_DATES_2026_27, LEAGUE_2026_27 as L, daysBetween, upcoming } from "@dwl/cba-rules";
import { daysLabel, useToday } from "@/components/countdown";
import { fullName, NBA_TEAMS } from "@/lib/nba-teams";

/**
 * Team-first navigation: pick your team once, then everything about it is one click away.
 * League views next, then the single-rule calculators, folded away.
 */

/** In the order an executive works: where we stand, who we have, what we can spend, what to do, when. */
const TEAM_TABS = [
  { seg: "", label: "Briefing" },
  { seg: "/roster", label: "Roster" },
  { seg: "/cap", label: "Cap & tax" },
  { seg: "/trade", label: "Trade lab" },
  { seg: "/calendar", label: "Calendar" },
];

const LEAGUE = [
  { href: "/", label: "League briefing" },
  { href: "/calendar", label: "Key dates" },
  { href: "/players", label: "Players" },
  { href: "/lab", label: "Model lab" },
  { href: "/glossary", label: "Glossary" },
];

const TOOLS = [
  { href: "/trade", label: "Trade checker" },
  { href: "/search", label: "Trade finder" },
  { href: "/sign", label: "Sign a free agent" },
  { href: "/resign", label: "Re-sign our player" },
  { href: "/waive", label: "Waive and stretch" },
  { href: "/contract", label: "Contract check" },
  { href: "/rookies", label: "Rookie scale" },
];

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
      className="block rounded px-2.5 py-1 text-link text-body hover:bg-slot-stripe hover:text-ink aria-[current=page]:bg-background aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:shadow-[inset_2px_0_0_var(--court)]"
    >
      {label}
    </Link>
  );
  const toolOpen = TOOLS.some((t) => t.href === path);

  return (
    <>
      <div className="flex items-center justify-between border-b bg-slot px-4 py-2.5 md:hidden">
        <Wordmark />
        <button
          type="button"
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpenOn(open ? null : path)}
          className="rounded border bg-background px-2.5 py-1 text-link font-semibold text-ink"
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <aside
        id="sidebar"
        className={`${open ? "block" : "hidden"} border-b bg-slot md:sticky md:top-0 md:block md:h-dvh md:w-56 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0`}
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

          <dl className="mx-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t pt-3 text-footer">
            <dt className="label col-span-2 pb-1">{L.season} lines</dt>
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
