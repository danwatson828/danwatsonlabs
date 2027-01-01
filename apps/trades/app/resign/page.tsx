import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ResignCheck } from "@/components/resign-check";

export const metadata: Metadata = { title: "Re-sign our player · Front Office" };

export default function ResignPage() {
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <PageHeader
        context="Rules tool"
        title="Can we keep him?"
        lead="How much we can pay our own free agent, for how long, and what he counts against our cap until he signs. It turns on how long he's been with us."
        note="2023 CBA, Art. VII §6(b) and §4(d), 2026-27 figures. Bonuses aren't counted."
      />
      <ResignCheck />
    </div>
  );
}
