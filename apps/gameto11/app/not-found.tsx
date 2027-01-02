import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found · Game to 11" };

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-start gap-4 px-3 py-10 sm:px-6">
      <h1 className="font-display text-2xl text-ink">Page not found</h1>
      <p className="text-lg">That page isn&apos;t here. The court is, though.</p>
      {/* A full load on purpose, like the logo: it starts the game clean. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="text-lg font-bold text-ink underline underline-offset-4">
        Pick two players
      </a>
    </div>
  );
}
