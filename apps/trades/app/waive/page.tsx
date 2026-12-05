import type { Metadata } from "next";
import { StretchCheck } from "@/components/stretch-check";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "What does waiving him cost? · NBA Front Office Hub" };

export default function WaivePage() {
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="What does waiving him cost?"
        lead={
          <>
            A waived player&apos;s salary still counts against the cap. A team can spread it over
            more seasons to make each one lighter. See what that does, season by season.
          </>
        }
        note={<>Stretch provision from the 2023 CBA, Art. VII §7(d)(6). 2026-27 cap.</>}
      />
      <StretchCheck />
    </div>
  );
}
