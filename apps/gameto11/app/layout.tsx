import type { Metadata } from "next";
import Link from "next/link";
import { Bungee, Nunito } from "next/font/google";
import { CaseStudyLink, SITE_ORIGIN } from "@dwl/ui/components/case-study-link";
import { BallMark } from "@/components/ball-mark";
import "./globals.css";

const bungee = Bungee({ subsets: ["latin"], weight: "400", variable: "--font-bungee" });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito" });

export const metadata: Metadata = {
  title: "Game to 11",
  description:
    "Pick any two NBA players from any era and watch them play one-on-one to 11. Then see who'd win 10,000 more, and why.",
  openGraph: { images: [{ url: "/og", width: 1200, height: 630, alt: "Game to 11" }] },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="gameto11" className={`${bungee.variable} ${nunito.variable}`}>
      <body className="min-h-dvh font-sans">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:block focus:p-3 focus:font-bold focus:text-accent"
        >
          Skip to content
        </a>
        <header className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-3 sm:px-6">
          {/* A full load on purpose: it clears the game and the link in the address bar. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/"
            className="flex items-center gap-2 font-display text-lg text-ink"
            aria-label="Game to 11, start over"
          >
            <BallMark size={22} />
            Game to 11
          </a>
        </header>
        <main id="content" tabIndex={-1} className="focus:outline-none">
          {children}
        </main>
        <footer className="border-t-2 border-ink bg-slot">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-3 py-4 text-xs sm:px-6">
            <span>
              Simulated games, called by Gus Glass, a fictional commentator. Stats from NBA box
              scores, 1946-47 through 2025-26.
            </span>
            <span className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <Link
                href="/real-games"
                className="inline-flex min-h-11 items-center text-sm font-bold text-ink underline-offset-4 hover:underline"
              >
                Tested on real games
              </Link>
              <CaseStudyLink slug="gameto11" />
            </span>
          </div>
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-3 text-xs sm:px-6">
            <span>© {new Date().getFullYear()} Dan Watson. All rights reserved.</span>
            <a
              href={SITE_ORIGIN}
              className="text-sm font-bold text-ink underline-offset-4 hover:underline"
            >
              danwatsonlabs.com
            </a>
          </div>
        </footer>
      </body>
    </html>
  );
}
