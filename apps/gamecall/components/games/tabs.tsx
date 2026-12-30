import Link from "next/link";

const TABS = [
  ["/games", "Every game"],
  ["/games/calls", "Best and worst calls"],
] as const;

/** The two ways into past games. */
export function GameTabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="Past games" className="mt-3 flex w-fit rounded-lg bg-slot p-1">
      {TABS.map(([href, name]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === on ? "page" : undefined}
          className={`flex min-h-11 items-center rounded-md px-4 text-sm font-semibold transition ${href === on ? "bg-accent text-accent-foreground" : "text-ink hover:bg-slot-stripe"}`}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
