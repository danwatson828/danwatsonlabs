import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found · Fourth Down" };

export default function NotFound() {
  return (
    <div className="min-h-80">
      <h1 className="mt-4 font-display text-verdict font-bold text-balance text-ink">
        That page isn&apos;t here.
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-pretty">
        The link may be old or mistyped. You can still set up a play, or pick a page above.
      </p>
      <Link
        href="/"
        className="mt-5 flex min-h-11 w-fit items-center rounded-lg bg-accent px-5 font-display text-lg font-semibold text-accent-foreground"
      >
        Make the call
      </Link>
    </div>
  );
}
