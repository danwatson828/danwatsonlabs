import type { Metadata } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import { Logo } from "@/components/logo";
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
  title: "Gamecall (preview)",
  description: "Go for it, kick or punt: what each choice does to the chance of winning.",
  robots: { index: false, follow: false },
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
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 md:py-5">
          <div className="flex min-w-0 flex-col gap-x-5 gap-y-1 md:flex-row md:items-center">
            {/* A plain link on purpose: it reloads, which clears the board. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="flex w-fit items-center gap-2.5 rounded-md text-ink">
              <Logo />
              <span className="font-display text-3xl leading-none font-bold tracking-wide">
                Gamecall
              </span>
            </a>
            <h1 className="text-pretty">Explore the best fourth-down call for any situation</h1>
          </div>
          <span className="max-w-24 shrink-0 self-start text-right text-xs text-muted-foreground md:max-w-none md:self-center md:text-sm">
            Preview, not yet calibrated
          </span>
        </header>
        <main
          id="content"
          tabIndex={-1}
          className="mx-auto max-w-6xl px-4 pb-10 focus:outline-none"
        >
          {children}
        </main>
        {/* No case-study link yet: the write-up comes with the public launch. */}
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
          </div>
        </footer>
      </body>
    </html>
  );
}
