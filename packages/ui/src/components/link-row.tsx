import Link from "next/link";
import { cn } from "../lib/utils";
import { GitHubMark } from "./github-mark";

export type RowLink = {
  label: string;
  href: string;
  arrow?: string;
  icon?: "github";
  /** Screen-reader suffix, so repeated labels stay distinguishable. */
  context?: string;
};

export function LinkRow({ links, className }: { links: RowLink[]; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 text-link font-semibold text-accent sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6 sm:gap-y-2",
        className,
      )}
    >
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="inline-flex items-center gap-1.5 whitespace-nowrap underline-offset-4 hover:underline"
        >
          {link.icon === "github" && <GitHubMark />}
          <span>
            {link.label}
            {link.context && <span className="sr-only">: {link.context}</span>}
          </span>
          {link.arrow && <span aria-hidden="true">{link.arrow}</span>}
        </Link>
      ))}
    </div>
  );
}
