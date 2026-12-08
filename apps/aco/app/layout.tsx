import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import { AppNav, type AppNavItem } from "@/components/app-nav";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-newsreader",
});

export const metadata: Metadata = {
  title: { default: "MSSP ACO Explorer", template: "%s | MSSP ACO Explorer" },
  description: "Explore Medicare Shared Savings Program ACO results using CMS public data.",
};

const nav: AppNavItem[] = [
  { label: "Overview", href: "/", icon: "home", match: ["/", "/year"] },
  { label: "ACOs", href: "/acos", icon: "list", match: ["/acos", "/aco"] },
  { label: "Compare", href: "/compare", icon: "compare", match: ["/compare"] },
  { label: "Explore", href: "/explore", icon: "explore", match: ["/explore"] },
  {
    label: "Insights",
    href: "/insights",
    icon: "insights",
    match: ["/insights", "/drivers", "/case-mix"],
  },
  // The Ask page needs the API, and isn't there without it.
  ...(process.env.NEXT_PUBLIC_API_URL
    ? [{ label: "Ask", href: "/ask", icon: "ask" as const, match: ["/ask"] }]
    : []),
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:p-4 focus:text-link focus:font-semibold focus:text-accent"
        >
          Skip to content
        </a>
        <AppNav items={nav} />
        <main id="content" tabIndex={-1} className="flex-1 pt-6 pb-16 focus:outline-none md:pt-10">
          {children}
        </main>
        <footer className="page-container pb-20 md:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-6 pb-12 text-footer text-muted-foreground">
            <span>
              Built from Medicare&apos;s public files, which have no patient records. Not affiliated
              with CMS. What-ifs here are estimates, not forecasts.
            </span>
            <CaseStudyLink slug="aco" />
          </div>
        </footer>
      </body>
    </html>
  );
}
