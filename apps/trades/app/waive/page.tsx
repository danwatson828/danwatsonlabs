import type { Metadata } from "next";
import { StretchCheck } from "@/components/stretch-check";

export const metadata: Metadata = { title: "What does waiving him cost? · NBA Front Office Hub" };

export default function WaivePage() {
  return (
    <div className="page-container flex flex-col gap-8 py-10 md:py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="font-serif text-title text-ink">What does waiving him cost?</h1>
        <p className="text-lead">
          A waived player&apos;s salary still counts against the cap. A team can spread it over more
          seasons to make each one lighter. See what that does, season by season.
        </p>
        <p className="text-footer text-muted-foreground">
          Stretch provision from the 2023 CBA, Art. VII §7(d)(6). 2026-27 cap.
        </p>
      </header>
      <StretchCheck />
    </div>
  );
}
