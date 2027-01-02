import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found · Front Office" };

export default function NotFound() {
  return (
    <div className="page-container flex flex-col items-start gap-3 py-10 md:py-14">
      <h1 className="text-title font-semibold text-ink">That page isn&apos;t here.</h1>
      <p className="max-w-[60ch] text-lead text-body">
        The link may be old, or the player may have left the league. Search for a team or player up
        top, or start from the league page.
      </p>
      <Link
        href="/"
        className="inline-flex min-h-10 items-center rounded bg-ink px-4 text-link font-semibold text-background"
      >
        See the league
      </Link>
    </div>
  );
}
