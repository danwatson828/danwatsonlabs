import type { Metadata } from "next";
import { ContractCheck } from "@/components/contract-check";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Is this contract allowed? · Front Office" };

export default function ContractPage() {
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <PageHeader
        context="Rules tool"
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
