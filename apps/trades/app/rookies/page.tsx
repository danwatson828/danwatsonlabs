import type { Metadata } from "next";
import { RookieScaleTool } from "@/components/rookie-scale";

export const metadata: Metadata = { title: "What a pick costs · NBA Front Office Hub" };

export default function RookiesPage() {
  return (
    <div className="page-container flex flex-col gap-8 py-10 md:py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="font-serif text-title text-ink">What does a first-round pick cost?</h1>
        <p className="text-lead">
          Every first-round pick is paid off a fixed scale. Pick a slot to see his four seasons, and
          what he counts against the cap before he even signs.
        </p>
        <p className="text-footer text-muted-foreground">
          2026-27 rookie scale from the 2023 CBA (Art. VIII, Exhibit B), grown with the cap. The
          same math gives the 2025 No. 1 pick&apos;s published deal to the dollar.
        </p>
      </header>
      <RookieScaleTool />
    </div>
  );
}
