import Link from "next/link";
import { cn } from "../lib/utils";

export type NavItem = { label: string; href: string; arrow?: string; highlight?: boolean };

/**
 * `home` puts a name link at the left and keeps the links on one line at every width.
 * Without it the links stack below 768 (design brief) unless `row` is set.
 */
export function SiteNav({
  items,
  label,
  row = false,
  home,
}: {
  items: NavItem[];
  label: string;
  row?: boolean;
  home?: { label: string; href: string };
}) {
  const inline = row || Boolean(home);
  return (
    <nav
      aria-label={label}
      className={cn(
        "page-container flex items-center",
        home ? "justify-between gap-4" : "justify-end",
        inline ? "py-5 md:py-7" : "py-7",
      )}
    >
      {home && (
        <Link
          href={home.href}
          className="font-serif text-prose whitespace-nowrap text-ink underline-offset-4 hover:underline md:text-wordmark"
        >
          {home.label}
        </Link>
      )}
      <ul
        className={cn(
          "flex md:flex-row md:items-center md:justify-end md:gap-6.5",
          inline ? "flex-wrap justify-end gap-x-4 gap-y-2" : "flex-col items-end gap-3",
        )}
      >
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className={cn(
                "text-link underline-offset-4 hover:underline",
                item.highlight
                  ? "font-semibold text-accent"
                  : "font-medium text-muted-foreground hover:text-ink",
              )}
            >
              {item.label}
              {item.arrow && <span aria-hidden="true"> {item.arrow}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
