"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

interface Entry {
  id: string;
  label: string;
}

/**
 * A menu of the page's sections, built from those marked `data-toc`, that tracks where you are.
 * A rail beside the page on wide screens; a strip of chips under the bar on a phone.
 */
const noop = () => () => {};

export function Toc() {
  // Read the sections once the page is in the DOM; the server has none to read.
  const listed = useSyncExternalStore(
    noop,
    () =>
      [...document.querySelectorAll<HTMLElement>("section[data-toc]")]
        .map((s) => `${s.id}|${s.dataset.toc}`)
        .join("\n"),
    () => "",
  );
  const entries = useMemo<Entry[]>(
    () =>
      listed
        ? listed.split("\n").map((line) => {
            const [id, label] = line.split("|");
            return { id: id!, label: label! };
          })
        : [],
    [listed],
  );
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>("section[data-toc]")];
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (items) => {
        for (const i of items) seen.set(i.target.id, i.isIntersecting);
        const first = sections.find((s) => seen.get(s.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-120px 0px -55% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (active)
      document
        .getElementById(`toc-${active}`)
        ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);

  if (entries.length < 2) return null;
  const link = (e: Entry, chip: boolean) => (
    <a
      id={chip ? `toc-${e.id}` : undefined}
      href={`#${e.id}`}
      aria-current={active === e.id ? "location" : undefined}
      className={
        chip
          ? "inline-block rounded-full border px-3 py-1 text-footer whitespace-nowrap text-muted-foreground aria-[current=location]:border-accent aria-[current=location]:bg-accent aria-[current=location]:text-accent-foreground"
          : "block border-l-2 border-transparent py-1.5 pl-3 text-footer text-muted-foreground hover:text-ink aria-[current=location]:border-accent aria-[current=location]:font-semibold aria-[current=location]:text-accent"
      }
    >
      {e.label}
    </a>
  );
  return (
    <>
      <nav
        aria-label="On this page"
        className="sticky top-14 z-20 -mx-6 overflow-x-auto border-b bg-background/95 px-6 py-2 backdrop-blur lg:hidden"
      >
        <ul className="flex min-w-max gap-2">
          {entries.map((e) => (
            <li key={e.id}>{link(e, true)}</li>
          ))}
        </ul>
      </nav>
      <nav aria-label="On this page" className="sticky top-24 hidden lg:block">
        <p className="mb-2 text-xs font-semibold tracking-wide text-subtle uppercase">
          On this page
        </p>
        <ul>
          {entries.map((e) => (
            <li key={e.id}>{link(e, false)}</li>
          ))}
        </ul>
      </nav>
    </>
  );
}

/** A long study page with its section menu beside it. */
export function WithToc({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12">
      <div>
        <Toc />
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
