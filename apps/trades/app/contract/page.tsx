import type { Metadata } from "next";
import { ContractCheck } from "@/components/contract-check";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Is this contract allowed? · NBA Front Office Hub" };

export default function ContractPage() {
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="Is this contract allowed?"
        lead={
          <>
            Set the salary, length and raises. See whether the CBA allows it, and the most and least
            this player could be paid.
          </>
        }
        note={
          <>
            2026-27 limits from the 2023 CBA. The max and minimum match the league&apos;s published
            figures.
          </>
        }
      />
      <ContractCheck />
    </div>
  );
}
