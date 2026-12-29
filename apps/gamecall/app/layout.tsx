import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const newsreader = Newsreader({ subsets: ["latin"], variable: "--font-newsreader" });

export const metadata: Metadata = {
  title: "Gamecall (preview)",
  description: "Go for it, kick or punt: what each choice does to the chance of winning.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:block focus:p-3 focus:font-semibold focus:text-accent"
        >
          Skip to content
        </a>
        <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <span className="font-serif text-wordmark font-medium text-ink">Gamecall</span>
          <span className="rounded-full border border-ink px-3 py-1 text-xs font-semibold text-ink">
            Preview, not yet calibrated
          </span>
        </header>
        <main
          id="content"
          tabIndex={-1}
          className="mx-auto max-w-5xl px-4 pb-10 focus:outline-none"
        >
          {children}
        </main>
        {/* No case-study link yet: the write-up comes with the public launch. */}
        <footer className="border-t">
          <div className="mx-auto max-w-5xl space-y-1 px-4 py-6 text-footer text-muted-foreground">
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
          </div>
        </footer>
      </body>
    </html>
  );
}
