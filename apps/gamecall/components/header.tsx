"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./logo";

const PAGES = [
  { href: "/", name: "Make the call" },
  { href: "/coaches", name: "Coaches", more: " & teams", also: ["/teams", "/league"] },
  { href: "/games", name: "Past games" },
  { href: "/model", name: "Model", also: ["/dataset"] },
];

export function Header() {
  // A shared call opens the same tool under its own address.
  const at = usePathname();
  const path = at === "/call" ? "/" : at;
  return (
    <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 pt-3 md:py-3">
      <div className="flex min-w-0 flex-col gap-x-5 gap-y-1 md:flex-row md:items-center">
        {/* A plain link on purpose: it reloads, which clears the board. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="flex w-fit items-center min-h-11 gap-2.5 text-ink">
          <Logo />
          <span className="font-display text-xl leading-none font-extrabold tracking-tight">
            Fourth Down
          </span>
        </a>
        {path === "/" && (
          <h1 className="text-sm text-pretty text-muted-foreground md:text-base">
            Go for it, kick or punt? See what wins more.
          </h1>
        )}
      </div>
      <nav
        aria-label="Pages"
        className="flex w-full items-center justify-between gap-3 md:w-auto md:gap-6"
      >
        {PAGES.map(({ href, name, more, also = [] }) => {
          const here =
            href === "/" ? path === "/" : [href, ...also].some((x) => path.startsWith(x));
          return (
            <Link
              key={href}
              href={href}
              aria-current={here ? "page" : undefined}
              className={`flex min-h-11 items-center border-b-3 pt-0.75 text-[0.9375rem] whitespace-nowrap transition-colors ${here ? "border-ink font-semibold text-ink" : "border-transparent text-muted-foreground hover:text-ink"}`}
            >
              {name}
              {/* There's no room for it on a phone. The tabs on the page say it there. */}
              {more && <span className="hidden whitespace-pre md:inline">{more}</span>}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
