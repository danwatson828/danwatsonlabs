import { CONTRACTS_SOURCE } from "@/lib/rosters";

/** What the real roster data is, and what it can't tell the trade tools. */
export function DataNote() {
  return (
    <>
      Real 2026-27 rosters and salaries as of {CONTRACTS_SOURCE.asOf} (source:{" "}
      <a href={CONTRACTS_SOURCE.url} className="underline">
        {CONTRACTS_SOURCE.name}
      </a>
      ). The data has no signing dates, options or dead money, so it can&apos;t flag a player who
      signed too recently to be traded, and payroll is rostered salary only.
    </>
  );
}
