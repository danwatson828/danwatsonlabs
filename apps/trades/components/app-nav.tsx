"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Trade checker" },
  { href: "/search", label: "Trade search" },
  { href: "/payroll", label: "Payroll" },
];

export function AppNav() {
  const path = usePathname();
  return (
    <header className="border-b">
      <div className="page-container flex flex-col gap-3 pt-5 md:flex-row md:items-end md:gap-10">
        <Link href="/" className="flex shrink-0 items-center gap-3 pb-3 md:pb-4">
          <span
            aria-hidden
            className="grid size-9 place-items-center rounded-sm bg-court font-serif text-lg text-accent-foreground"
          >
            FO
          </span>
          <span className="font-serif text-2xl leading-none tracking-wide text-ink uppercase">
            Front Office
          </span>
        </Link>
        <nav aria-label="Main" className="-mb-px overflow-x-auto">
          <ul className="flex gap-6 font-serif text-lg tracking-wide whitespace-nowrap uppercase">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={path === l.href ? "page" : undefined}
                  className="block border-b-2 border-transparent pb-3 text-muted-foreground hover:text-ink aria-[current=page]:border-court aria-[current=page]:text-ink md:pb-4"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
