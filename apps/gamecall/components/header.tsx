"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./logo";

const PAGES = [
  { href: "/", name: "Make the call" },
  { href: "/coaches", name: "Coaches", also: ["/teams", "/league"] },
  { href: "/games", name: "Past games" },
];

export function Header() {
  // A shared call opens the same tool under its own address.
  const at = usePathname();
  const path = at === "/call" ? "/" : at;
  return (
    <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 md:py-5">
      <div className="flex min-w-0 flex-col gap-x-5 gap-y-1 md:flex-row md:items-center">
        {/* A plain link on purpose: it reloads, which clears the board. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="flex w-fit items-center gap-2.5 rounded-md text-ink">
          <Logo />
          <span className="font-display text-3xl leading-none font-bold tracking-wide">
            Fourth Down
          </span>
        </a>
        {path === "/" && <h1 className="text-pretty">Explore the best call for any situation</h1>}
      </div>
      <nav aria-label="Pages" className="-ml-3 flex items-center gap-1 md:ml-0">
        {PAGES.map(({ href, name, also = [] }) => {
          const here =
            href === "/" ? path === "/" : [href, ...also].some((x) => path.startsWith(x));
          return (
            <Link
              key={href}
              href={href}
              aria-current={here ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-md px-3 font-display text-lg font-semibold transition-colors ${here ? "bg-slot text-ink" : "text-muted-foreground hover:text-ink"}`}
            >
              {name}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
