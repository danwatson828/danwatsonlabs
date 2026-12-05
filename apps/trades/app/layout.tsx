import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import { AppNav } from "@/components/app-nav";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const newsreader = Newsreader({ subsets: ["latin"], variable: "--font-newsreader" });

export const metadata: Metadata = {
  title: "NBA Front Office Hub",
  description: "Check NBA trades against the 2023 CBA, with the rule behind every verdict.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <AppNav />
        <main className="flex-1">{children}</main>
        <footer className="border-t">
          <div className="page-container flex flex-wrap items-center justify-between gap-3 py-6 text-footer text-muted-foreground">
            <span>Example teams and players are fictional. Not affiliated with the NBA.</span>
            <CaseStudyLink slug="trades" />
          </div>
        </footer>
      </body>
    </html>
  );
}
