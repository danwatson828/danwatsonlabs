"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface AppNavItem {
  label: string;
  href: string;
  icon: keyof typeof ICONS;
  /** Paths, by prefix, that count as being in this part of the app. */
  match: string[];
}

const ICONS = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  compare: "M4 4h6v16H4zM14 4h6v16h-6z",
  insights: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  ask: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
  explore: "M3 21h18M3 21V3M7.5 15.5h.01M11 11h.01M15 13h.01M18.5 6.5h.01M12 7h.01",
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

const isIn = (path: string, item: AppNavItem) =>
  item.match.some((m) => (m === "/" ? path === "/" : path === m || path.startsWith(`${m}/`)));

/** A bar along the top on wider screens, and tabs along the bottom on a phone, like an app. */
export function AppNav({ items }: { items: AppNavItem[] }) {
  const path = usePathname();
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="page-container flex h-14 items-center justify-between gap-6 md:h-16">
          <Link href="/" className="flex items-baseline gap-2 text-ink">
            <span className="font-serif text-2xl leading-none">ACO Explorer</span>
            <span className="hidden text-footer text-subtle lg:inline">
              Medicare Shared Savings Program
            </span>
          </Link>
          <nav aria-label="Main" className="hidden md:block">
            <ul className="flex items-center gap-1">
              {items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isIn(path, item) ? "page" : undefined}
                    className="rounded-full px-4 py-2 text-link font-medium text-muted-foreground hover:bg-slot hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="flex">
          {items.map((item) => (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={isIn(path, item) ? "page" : undefined}
                className="flex flex-col items-center gap-1 py-2 text-xs font-medium text-muted-foreground aria-[current=page]:text-accent"
              >
                <Icon name={item.icon} />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
