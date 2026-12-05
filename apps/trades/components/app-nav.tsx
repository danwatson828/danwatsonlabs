"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Trade checker" },
  { href: "/search", label: "Trade search" },
  { href: "/payroll", label: "Payroll" },
  { href: "/players", label: "Players" },
  { href: "/teams", label: "Teams" },
];

export function AppNav() {
  const path = usePathname();
  return (
    <header className="border-b">
      <nav
        aria-label="Main"
        className="page-container flex flex-wrap items-center gap-x-6 gap-y-2 py-4"
      >
        <span className="font-serif text-heading text-ink">Front Office Hub</span>
        <ul className="flex gap-5 text-link">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={path === l.href ? "page" : undefined}
                className="text-muted-foreground hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
