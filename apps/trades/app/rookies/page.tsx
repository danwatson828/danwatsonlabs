import type { Metadata } from "next";
import { RookieScaleTool } from "@/components/rookie-scale";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "What a pick costs · NBA Front Office Hub" };

export default function RookiesPage() {
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="What does a first-round pick cost?"
        lead={
          <>
            Every first-round pick is paid off a fixed scale. Pick a slot to see his four seasons,
            and what he counts against the cap before he even signs.
          </>
        }
        note={
          <>
            2026-27 rookie scale from the 2023 CBA (Art. VIII, Exhibit B), grown with the cap. The
            same math gives the 2025 No. 1 pick&apos;s published deal to the dollar.
          </>
        }
      />
      <RookieScaleTool />
    </div>
  );
}
