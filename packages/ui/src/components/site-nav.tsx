import * as React from "react";
import Link from "next/link";
import { cn } from "../lib/utils";

export type NavItem = {
  label: string;
  href: string;
  arrow?: string;
  highlight?: boolean;
  /** Opens in a new tab as a plain link, for a file or another site. */
  newTab?: boolean;
  /** Screen-reader-only words after the label, e.g. "PDF, opens in a new tab". */
  hint?: string;
};

/**
 * `home` puts the site's name (any element, e.g. a logo and wordmark) at the left: on phones the
 * links sit on a row under it, from 640 up beside it. Without `home` the links stack below 768
 * (design brief) unless `row` is set.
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
  home?: { label: React.ReactNode; href: string };
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "page-container flex",
        home
          ? "flex-col items-start gap-3 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 md:py-7"
          : cn("items-center justify-end", row ? "py-5 md:py-7" : "py-7"),
      )}
    >
      {home && (
        <Link href={home.href} className="text-ink transition-opacity hover:opacity-80">
          {home.label}
        </Link>
      )}
      <ul
        className={cn(
          "flex md:flex-row md:items-center md:gap-6.5",
          home
            ? "flex-wrap items-center gap-x-5 gap-y-2"
            : cn(
                "md:justify-end",
                row ? "flex-wrap justify-end gap-x-4 gap-y-2" : "flex-col items-end gap-3",
              ),
        )}
      >
        {items.map((item) => {
          const className = cn(
            "text-link underline-offset-4 hover:underline",
            item.highlight
              ? "font-semibold text-accent"
              : "font-medium text-muted-foreground hover:text-ink",
          );
          const content = (
            <>
              {item.label}
              {item.hint && <span className="sr-only"> ({item.hint})</span>}
              {item.arrow && <span aria-hidden="true"> {item.arrow}</span>}
            </>
          );
          return (
            <li key={item.href}>
              {item.newTab ? (
                <a href={item.href} target="_blank" rel="noopener noreferrer" className={className}>
                  {content}
                </a>
              ) : (
                <Link href={item.href} className={className}>
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
