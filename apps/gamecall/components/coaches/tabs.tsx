import Link from "next/link";

const TABS = [
  ["/coaches", "Coaches"],
  ["/teams", "Teams"],
  ["/league", "League"],
] as const;

/** The three ways to look at the grades. */
export function Tabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="Grades" className="mt-3 flex w-fit rounded-lg bg-slot p-1">
      {TABS.map(([href, name]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === on ? "page" : undefined}
          className={`flex min-h-10 items-center rounded-md px-4 text-sm font-semibold transition ${href === on ? "bg-accent text-accent-foreground" : "text-ink hover:bg-slot-stripe"}`}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
