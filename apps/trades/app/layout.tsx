import type { Metadata } from "next";
import { Public_Sans } from "next/font/google";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import { PlayerDrawerProvider } from "@/components/player-drawer";
import { Search, type SearchItem } from "@/components/search";
import { DeadlineChip } from "@/components/deadline-chip";
import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { DATA_TODAY } from "@/lib/today";
import { LEAGUE_PLAYERS, SEASONS, TEAMS } from "@/lib/league";
import "./globals.css";

const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans" });

export const metadata: Metadata = {
  title: "Front Office: run an NBA team by the numbers",
  description:
    "See where every NBA team is headed, what it can spend, and whether a trade works, checked against the league's real salary rules.",
};

/** Every projected Game Score, sorted: the league spread the player panel compares against. */
const DIST = LEAGUE_PLAYERS.flatMap((p) =>
  p.gs === undefined ? [] : [Math.round(p.gs * 10) / 10],
).sort((a, b) => a - b);

const SEARCH: SearchItem[] = [
  ...TEAMS.map((t) => ({
    kind: "team" as const,
    label: t.name,
    sub: t.code,
    href: `/team/${t.code}`,
  })),
  ...LEAGUE_PLAYERS.filter((p) => p.hasPage).map((p) => ({
    kind: "player" as const,
    label: p.name,
    sub: [p.team, p.pos].filter(Boolean).join(" · "),
    href: `/player/${p.id}`,
  })),
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="frontoffice" className={publicSans.variable}>
      <body className="min-h-dvh md:flex">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:p-4 focus:text-link focus:font-semibold focus:text-accent"
        >
          Skip to content
        </a>
        <Sidebar today={DATA_TODAY} />
        <div className="flex min-w-0 flex-1 flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
          <header className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur md:gap-3 md:px-6">
            <Link href="/" aria-label="Front Office home" className="flex shrink-0 p-1 md:hidden">
              <span aria-hidden className="size-3 rounded-full bg-court" />
            </Link>
            <Search items={SEARCH} />
            <DeadlineChip today={DATA_TODAY} />
          </header>
          <main id="content" tabIndex={-1} className="flex-1 focus:outline-none">
            <PlayerDrawerProvider seasons={SEASONS} dist={DIST}>
              {children}
            </PlayerDrawerProvider>
          </main>
          <footer className="border-t">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-footer text-muted-foreground md:px-6">
              <span>
                Salary rules come from the league&apos;s 2023 labor deal (the CBA). Each page says
                where its data comes from. Not affiliated with the NBA.
              </span>
              <CaseStudyLink slug="trades" />
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
