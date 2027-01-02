import type { Metadata } from "next";
import { RookieScaleTool } from "@/components/rookie-scale";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "First-round pick salaries · Front Office" };

export default function RookiesPage() {
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <PageHeader
        context="Rules tool"
        title="Rookie scale: first-round pick salaries"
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
