import Link from "next/link";
import { cn } from "../lib/utils";

export type NavItem = { label: string; href: string; arrow?: string; highlight?: boolean };

/** Stacks below 768 (design brief). `row` keeps it on one line, for apps with short labels. */
export function SiteNav({
  items,
  label,
  row = false,
}: {
  items: NavItem[];
  label: string;
  row?: boolean;
}) {
  return (
    <nav aria-label={label} className={cn("page-container", row ? "py-5 md:py-7" : "py-7")}>
      <ul
        className={cn(
          "flex md:flex-row md:items-center md:justify-end md:gap-6.5",
          row ? "flex-wrap justify-end gap-x-5 gap-y-2" : "flex-col items-end gap-3",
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
