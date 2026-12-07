"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { teamColor } from "@/lib/team-brand";

const TABS = [
  { seg: "", label: "Briefing" },
  { seg: "/roster", label: "Roster" },
  { seg: "/cap", label: "Cap & tax" },
  { seg: "/trade", label: "Trade lab" },
  { seg: "/calendar", label: "Calendar" },
];

export function TeamTabs({ code }: { code: string }) {
  const path = usePathname();
  return (
    <nav
      aria-label="Team"
      className="-mb-px flex gap-1 overflow-x-auto"
      style={{ "--team": teamColor(code) } as React.CSSProperties}
    >
      {TABS.map((t) => {
        const href = `/team/${code}${t.seg}`;
        return (
          <Link
            key={t.seg}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className="whitespace-nowrap border-b-2 border-transparent px-2.5 py-1.5 text-link font-semibold text-muted-foreground hover:text-ink aria-[current=page]:border-(--team) aria-[current=page]:text-ink"
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
