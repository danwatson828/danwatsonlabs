"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./logo";

const PAGES = [
  { href: "/", name: "Make the call" },
  { href: "/sheet", name: "Call sheet" },
  { href: "/coaches", name: "Coaches & teams", also: ["/teams", "/league"] },
  { href: "/games", name: "Past games" },
  { href: "/model", name: "Model", also: ["/dataset"] },
];

function Links({ path, className }: { path: string; className: (here: boolean) => string }) {
  return PAGES.map(({ href, name, also = [] }) => {
    const here = href === "/" ? path === "/" : [href, ...also].some((x) => path.startsWith(x));
    return (
      <Link
        key={href}
        href={href}
        aria-current={here ? "page" : undefined}
        className={`flex min-h-12 items-center ${className(here)}`}
      >
        {name}
      </Link>
    );
  });
}

export function Header() {
  // A shared call opens the same tool under its own address.
  const at = usePathname();
  const path = at === "/call" ? "/" : at;
  // Kept as the page it was opened on, so going to another one closes it.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === at;
  return (
    <header className="bg-ink text-chalk [--logo-box:var(--chalk)] [--logo-mark:var(--ink)] md:border-b md:bg-background md:text-ink md:[--logo-box:var(--ink)] md:[--logo-mark:var(--chalk)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4">
        <div className="flex items-center gap-x-5">
          {/* A plain link on purpose: it reloads, which clears the board. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="flex min-h-12 w-fit items-center gap-2.5">
            <Logo color={(name) => (name === "ink" ? "var(--logo-box)" : "var(--logo-mark)")} />
            <span className="text-lg leading-none font-bold">Fourth Down</span>
          </a>
          {path === "/" && (
            <h1 className="text-sm text-muted-foreground max-lg:sr-only">
              Go for it, kick or punt? See what wins more.
            </h1>
          )}
        </div>
        <nav aria-label="Pages" className="flex gap-6 text-[0.9375rem] max-md:hidden">
          <Links
            path={path}
            className={(here) =>
              here
                ? "font-semibold shadow-[inset_0_-3px_var(--ink)]"
                : "text-muted-foreground transition-colors hover:text-ink"
            }
          />
        </nav>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="menu"
          onClick={() => setOpenAt(open ? null : at)}
          className="-mr-4 min-h-12 px-4 font-semibold md:hidden"
        >
          {open ? "Close" : "Menu"}
        </button>
        <nav
          id="menu"
          aria-label="Pages"
          hidden={!open}
          className="w-full border-t border-ink-line pb-2 md:hidden"
        >
          <Links
            path={path}
            className={(here) =>
              here
                ? "border-l-3 border-first-down pl-3 text-lg font-semibold"
                : "border-l-3 border-transparent pl-3 text-lg text-on-ink"
            }
          />
        </nav>
      </div>
    </header>
  );
}
