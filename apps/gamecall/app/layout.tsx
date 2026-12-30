import type { Metadata } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import Link from "next/link";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import { Header } from "@/components/header";
import { cardImage, ORIGIN } from "@/lib/preview";
import "./globals.css";

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-barlow",
});
const condensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-barlow-condensed",
});

export const metadata: Metadata = {
  metadataBase: new URL(ORIGIN),
  title: "Gamecall: what each NFL call does to the chance of winning",
  description:
    "Set any NFL situation and see each option's chance of winning, how sure the model is, and what would change the answer.",
  openGraph: { siteName: "Gamecall", type: "website", images: [cardImage()] },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="gamecall" className={`${barlow.variable} ${condensed.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:block focus:p-3 focus:font-semibold focus:text-accent"
        >
          Skip to content
        </a>
        <Header />
        <main
          id="content"
          tabIndex={-1}
          className="mx-auto max-w-6xl px-4 pb-10 focus:outline-none"
        >
          {children}
        </main>
        <footer className="border-t">
          <div className="mx-auto max-w-6xl space-y-1 px-4 py-6 text-footer text-muted-foreground">
            <p>Unofficial. Not affiliated with or endorsed by the NFL or its teams.</p>
            <p>
              Play data:{" "}
              <a
                href="https://github.com/nflverse/nflverse-data"
                className="underline underline-offset-4 hover:text-ink"
              >
                nflverse
              </a>{" "}
              (CC BY 4.0).
            </p>
            <div className="flex flex-wrap gap-x-6 *:inline-flex *:min-h-11 *:items-center">
              <CaseStudyLink slug="gamecall" />
              <Link href="/dataset" className="underline-offset-4 hover:text-ink hover:underline">
                Download the data
              </Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
