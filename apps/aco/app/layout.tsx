import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import { SiteNav } from "@dwl/ui/components/site-nav";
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

const nav = [
  { label: "ACOs", href: "/" },
  { label: "What matters", href: "/drivers" },
  { label: "Case mix proof", href: "/case-mix" },
  // The Ask page needs the API, and isn't there without it.
  ...(process.env.NEXT_PUBLIC_API_URL ? [{ label: "Ask", href: "/ask" }] : []),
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
        <header>
          <SiteNav items={nav} label="Main" row />
        </header>
        <main id="content" tabIndex={-1} className="flex-1 pb-16 focus:outline-none">
          {children}
        </main>
        <footer className="page-container">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-6 pb-12 text-footer text-muted-foreground">
            <span>
              CMS public use files, aggregate only. Not affiliated with CMS. Scenarios are not
              forecasts.
            </span>
            <CaseStudyLink slug="aco" />
          </div>
        </footer>
      </body>
    </html>
  );
}
