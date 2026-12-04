"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Year } from "@/lib/types";

/** Years as pills. On an ACO's profile, switching year keeps the tab you're on. */
export function YearSwitch({
  links,
  current,
  keepTab = false,
}: {
  links: { year: Year; href: string }[];
  current: Year;
  keepTab?: boolean;
}) {
  const path = usePathname();
  // /aco/<id>/<year>/<tab>: keep whatever follows the year.
  const tab = keepTab ? path.split("/").slice(4).join("/") : "";
  return (
    <nav aria-label="Performance year">
      <ul className="flex flex-wrap gap-2">
        {links.map(({ year: y, href }) => (
          <li key={y}>
            <Link
              prefetch={false}
              scroll={false}
              href={`${href}${tab ? `/${tab}` : ""}`}
              aria-current={y === current ? "page" : undefined}
              className="inline-block rounded-full border px-4 py-1.5 text-footer font-semibold text-muted-foreground hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:border-accent aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
            >
              {y}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
