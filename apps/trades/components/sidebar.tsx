"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LEAGUE_2026_27 as L } from "@dwl/cba-rules";
import { fullName, NBA_TEAMS } from "@/lib/nba-teams";

const SECTIONS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Trades",
    links: [
      { href: "/trade", label: "Trade checker" },
      { href: "/search", label: "Trade finder" },
    ],
  },
  {
    title: "Signings",
    links: [
      { href: "/sign", label: "Can we sign him?" },
      { href: "/resign", label: "Re-sign our player" },
      { href: "/contract", label: "Contract check" },
      { href: "/rookies", label: "Rookie scale" },
    ],
  },
  {
    title: "Roster moves",
    links: [{ href: "/waive", label: "Waive and stretch" }],
  },
  {
    title: "League",
    links: [
      { href: "/", label: "All teams" },
      { href: "/payroll", label: "Cap sheets" },
      { href: "/players", label: "Players" },
      { href: "/teams", label: "Team ratings" },
    ],
  },
];

const STORE = "fo-team";
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};
const m = (n: number) => `$${(n / 1_000_000).toFixed(1)}M`;

export function Sidebar() {
  const path = usePathname();
  const router = useRouter();
  // The menu (phones only) closes on navigation: it's open only for the path it was opened on.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const onTeam = path.match(/^\/team\/([A-Z]{3})/)?.[1];
  const saved = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORE),
    () => null,
  );
  const team = onTeam ?? saved ?? "";

  useEffect(() => {
    if (onTeam && localStorage.getItem(STORE) !== onTeam) {
      localStorage.setItem(STORE, onTeam);
      window.dispatchEvent(new StorageEvent("storage", { key: STORE }));
    }
  }, [onTeam]);

  const link = (href: string, label: string) => (
    <Link
      href={href}
      aria-current={path === href ? "page" : undefined}
      className="block rounded-md px-3 py-1.5 text-link text-body hover:bg-slot-stripe hover:text-ink aria-[current=page]:bg-background aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:shadow-[inset_3px_0_0_var(--court)]"
    >
      {label}
    </Link>
  );

  return (
    <>
      <div className="flex items-center justify-between border-b bg-slot px-4 py-3 md:hidden">
        <Wordmark />
        <button
          type="button"
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpenOn(open ? null : path)}
          className="rounded-md border bg-background px-3 py-1.5 text-link font-semibold text-ink"
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <aside
        id="sidebar"
        className={`${open ? "block" : "hidden"} border-b bg-slot md:sticky md:top-0 md:block md:h-dvh md:w-64 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0`}
      >
        <div className="flex flex-col gap-6 px-3 py-5">
          <div className="hidden px-3 md:block">
            <Wordmark />
          </div>

          <div className="flex flex-col gap-2 px-3">
            <label
              htmlFor="team-switch"
              className="text-footer font-semibold text-muted-foreground"
            >
              Your team
            </label>
            <select
              id="team-switch"
              value={team}
              onChange={(e) => e.target.value && router.push(`/team/${e.target.value}`)}
              className="rounded-md border bg-background px-2 py-2 text-link font-semibold text-ink"
            >
              <option value="">Choose a team</option>
              {NBA_TEAMS.toSorted((a, b) => a.city.localeCompare(b.city)).map((t) => (
                <option key={t.code} value={t.code}>
                  {fullName(t)}
                </option>
              ))}
            </select>
            {team && !onTeam && link(`/team/${team}`, "Back to your team")}
          </div>

          <nav aria-label="Main" className="flex flex-col gap-5">
            {SECTIONS.map((s) => (
              <div key={s.title} className="flex flex-col gap-0.5">
                <h2 className="px-3 pb-1 text-footer font-semibold text-muted-foreground">
                  {s.title}
                </h2>
                {s.links.map((l) => (
                  <div key={l.href}>{link(l.href, l.label)}</div>
                ))}
              </div>
            ))}
          </nav>

          <dl className="mx-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t pt-4 text-footer">
            <dt className="col-span-2 pb-1 font-semibold text-muted-foreground">
              {L.season} lines
            </dt>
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
    <Link href="/" className="flex items-center gap-2.5">
      <span aria-hidden className="size-3 rounded-full bg-court" />
      <span className="text-blurb font-semibold tracking-tight text-ink">Front Office</span>
    </Link>
  );
}
