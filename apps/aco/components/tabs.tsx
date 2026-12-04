"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export interface Tab {
  label: string;
  href: string;
}

/**
 * Screens within one part of the app, each its own URL. On a phone the row scrolls sideways
 * and keeps the open tab in view.
 */
export function Tabs({ tabs, label }: { tabs: Tab[]; label: string }) {
  const path = usePathname();
  const current = tabs.find((t) => t.href === path) ?? tabs[0]!;
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  return (
    <nav aria-label={label} className="-mx-6 overflow-x-auto border-b md:mx-0">
      <ul className="flex min-w-max gap-1 px-6 md:px-0">
        {tabs.map((t) => {
          const on = t === current;
          return (
            <li key={t.href}>
              <Link
                ref={on ? ref : undefined}
                href={t.href}
                scroll={false}
                aria-current={on ? "page" : undefined}
                className="-mb-px inline-block border-b-2 border-transparent px-3 py-3 text-link font-medium whitespace-nowrap text-muted-foreground hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:border-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent"
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
