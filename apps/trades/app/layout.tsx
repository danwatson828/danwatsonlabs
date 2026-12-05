import type { Metadata } from "next";
import { Public_Sans } from "next/font/google";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";

const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans" });

export const metadata: Metadata = {
  title: "NBA Front Office Hub",
  description:
    "Every team's cap sheet, plus trades, signings and contracts checked against the CBA.",
};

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
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <main id="content" tabIndex={-1} className="flex-1 focus:outline-none">
            {children}
          </main>
          <footer className="border-t">
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-6 text-footer text-muted-foreground md:px-10">
              <span>
                Rules from the 2023 NBA–NBPA CBA. Each page names its data source. Not affiliated
                with the NBA.
              </span>
              <CaseStudyLink slug="trades" />
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
