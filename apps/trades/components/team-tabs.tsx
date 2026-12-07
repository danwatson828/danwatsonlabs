"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { seg: "", label: "Overview" },
  { seg: "/roster", label: "Roster" },
  { seg: "/cap", label: "Cap & options" },
  { seg: "/trade", label: "Trade builder" },
];

export function TeamTabs({ code }: { code: string }) {
  const path = usePathname();
  return (
    <nav aria-label="Team" className="-mb-px flex gap-1 overflow-x-auto">
      {TABS.map((t) => {
        const href = `/team/${code}${t.seg}`;
        return (
          <Link
            key={t.seg}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className="whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-link font-semibold text-muted-foreground hover:text-ink aria-[current=page]:border-court aria-[current=page]:text-ink"
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
