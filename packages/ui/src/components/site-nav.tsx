import Link from "next/link";
import { cn } from "../lib/utils";

export type NavItem = { label: string; href: string; arrow?: string; highlight?: boolean };

export function SiteNav({ items, label }: { items: NavItem[]; label: string }) {
  return (
    <nav aria-label={label} className="page-container py-7">
      <ul className="flex flex-col items-end gap-3 md:flex-row md:items-center md:justify-end md:gap-6.5">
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
