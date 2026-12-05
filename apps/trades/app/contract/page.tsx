import type { Metadata } from "next";
import { ContractCheck } from "@/components/contract-check";

export const metadata: Metadata = { title: "Is this contract allowed? · NBA Front Office Hub" };

export default function ContractPage() {
  return (
    <div className="page-container flex flex-col gap-8 py-10 md:py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="font-serif text-title text-ink">Is this contract allowed?</h1>
        <p className="text-lead">
          Set the salary, length and raises. See whether the CBA allows it, and the most and least
          this player could be paid.
        </p>
        <p className="text-footer text-muted-foreground">
          2026-27 limits from the 2023 CBA. The max and minimum match the league&apos;s published
          figures.
        </p>
      </header>
      <ContractCheck />
    </div>
  );
}
