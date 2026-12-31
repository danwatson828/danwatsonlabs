import Link from "next/link";
import type { ReactNode } from "react";

/** The dark band that opens every page but the call page: where you are, and the main result. */
export function Top(p: { nav?: ReactNode; title: ReactNode; about?: ReactNode; cells?: Cell[] }) {
  return (
    <div className="full-bleed bg-ink text-chalk max-md:border-t max-md:border-ink-line">
      <div className="mx-auto max-w-6xl md:flex md:justify-between md:gap-10 md:px-4">
        <div className="min-w-0 px-4 pb-4 md:px-0 md:pb-6">
          {p.nav}
          <h1 className="pt-3 text-[1.625rem] leading-[1.12] font-bold tracking-[-0.02em] text-balance md:text-verdict">
            {p.title}
          </h1>
          {p.about && (
            <div className="mt-2 text-on-ink [&_.team-block]:ring-1 [&_.team-block]:ring-chalk/30">
              {p.about}
            </div>
          )}
        </div>
        {p.cells && <Cells cells={p.cells} />}
      </div>
    </div>
  );
}

export interface Cell {
  value: string;
  name: string;
  tone?: "good" | "bad";
}
const TONE = { good: "text-first-down", bad: "text-low-on-ink" };

/** Results side by side, set like scores. */
function Cells({ cells }: { cells: Cell[] }) {
  // The longest one sets the size for all, so "278–193–2" fits and they still match.
  const longest = Math.max(...cells.map((c) => c.value.length));
  const size =
    longest > 8
      ? "text-[clamp(1.0625rem,5.4vw,1.375rem)] md:text-3xl"
      : longest > 5
        ? "text-[clamp(1.25rem,6.4vw,1.625rem)] md:text-4xl"
        : "text-[2.125rem] md:text-[2.5rem]";
  return (
    <dl className="flex border-t border-ink-line md:shrink-0 md:items-center md:border-0">
      {cells.map((c) => (
        <div
          key={c.name}
          className="flex min-w-0 flex-1 flex-col-reverse px-1.5 py-3 text-center not-first:border-l not-first:border-ink-line md:min-w-36 md:flex-none md:px-5"
        >
          <dt className="mt-1.5 text-sm leading-tight text-on-ink">{c.name}</dt>
          <dd
            className={`leading-none font-bold whitespace-nowrap tabular-nums ${size} ${c.tone ? TONE[c.tone] : ""}`}
          >
            {c.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The pages of one part of the site. */
export function InkTabs(p: { label: string; on: string; tabs: readonly (readonly string[])[] }) {
  return (
    <nav aria-label={p.label} className="flex gap-6">
      {p.tabs.map(([href, name]) => (
        <Link
          key={href}
          href={href!}
          aria-current={href === p.on ? "page" : undefined}
          className={`flex min-h-12 items-center ${href === p.on ? "font-semibold shadow-[inset_0_-3px_var(--first-down)]" : "text-on-ink hover:text-chalk"}`}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}

export function Back({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-12 w-fit items-center text-on-ink underline underline-offset-4 hover:text-chalk"
    >
      {children}
    </Link>
  );
}

/** The line under the band: what's shown, and how to change it. Dark on a phone, as on the board. */
export function Strip({ children }: { children: ReactNode }) {
  return (
    <div className="max-md:full-bleed flex min-h-12 items-center justify-between gap-4 max-md:border-t max-md:border-ink-line max-md:bg-ink max-md:px-4 max-md:text-chalk md:mt-4 md:border-y md:text-ink">
      {children}
    </div>
  );
}

/** One part of a page. With room, its name sits beside it. */
export function Part(p: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={p.id}
      className="mt-10 border-t pt-6 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-x-10"
    >
      <h2 id={p.id} className="text-section font-semibold text-balance text-ink">
        {p.title}
      </h2>
      <div className="max-w-3xl space-y-4 max-lg:mt-3">{p.children}</div>
    </section>
  );
}

/** A part that starts closed. */
export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="mt-8 border-t pt-5">
      <summary className="text-section font-semibold text-ink">{title}</summary>
      <div className="mt-4 max-w-3xl lg:ml-78">{children}</div>
    </details>
  );
}

/** Shows more of a list. */
export function More({ left, onMore }: { left: number; onMore: () => void }) {
  if (left <= 0) return null;
  return (
    <button
      type="button"
      onClick={onMore}
      className="mt-4 min-h-12 w-full border border-slot-border font-semibold text-ink hover:bg-slot"
    >
      Show more ({left.toLocaleString("en-US")} left)
    </button>
  );
}
