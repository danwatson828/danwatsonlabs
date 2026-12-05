import type { Metadata } from "next";
import { Barlow, Barlow_Condensed, IBM_Plex_Mono } from "next/font/google";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import { AppNav } from "@/components/app-nav";
import { LeagueTicker } from "@/components/league-ticker";
import "./globals.css";

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-barlow",
});
const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-barlow-condensed",
});
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
});

export const metadata: Metadata = {
  title: "NBA Front Office Hub",
  description: "Trades, the cap sheet, signings and contracts, checked against the NBA's 2023 CBA.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="frontoffice"
      className={`${barlow.variable} ${barlowCondensed.variable} ${plexMono.variable}`}
    >
      <body className="flex min-h-dvh flex-col">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:p-4 focus:text-link focus:font-semibold focus:text-accent"
        >
          Skip to content
        </a>
        <LeagueTicker />
        <AppNav />
        <main id="content" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <footer className="border-t bg-slot">
          <div className="page-container flex flex-col gap-4 py-8 text-footer text-muted-foreground md:flex-row md:items-center md:justify-between">
            <p className="max-w-xl">
              <span className="kicker mr-2">Fine print</span>
              Rules from the 2023 NBA–NBPA CBA. Example teams are made up; real data names its
              source on the page. Not affiliated with the NBA.
            </p>
            <CaseStudyLink slug="trades" />
          </div>
        </footer>
      </body>
    </html>
  );
}
