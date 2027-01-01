import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { Footer } from "@dwl/ui/components/footer";
import { SiteNav } from "@dwl/ui/components/site-nav";
import { Brand } from "@/components/brand";
import { footerLinks, nav, site, siteUrl } from "@/content/site";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-newsreader",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: site.title, template: `%s | ${site.title}` },
  description: site.description,
  openGraph: { type: "website", siteName: site.title },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:p-4 focus:text-link focus:font-semibold focus:text-accent"
        >
          {site.skipLink}
        </a>
        <header>
          <SiteNav items={nav} label={site.navLabel} home={{ href: "/", label: <Brand /> }} />
        </header>
        <main id="content" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <Footer name={site.name} links={footerLinks} />
      </body>
    </html>
  );
}
