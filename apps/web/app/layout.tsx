import type { Metadata } from "next";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dan Watson Labs",
  description: "Product, AI, and analytics work by Dan Watson.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <main className="flex-1">{children}</main>
        <footer className="border-t">
          <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4 text-sm text-muted-foreground">
            <span>danwatsonlabs.com</span>
            <CaseStudyLink slug="site" />
          </div>
        </footer>
      </body>
    </html>
  );
}
