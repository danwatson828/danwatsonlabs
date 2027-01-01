import { readable } from "@dwl/cba-rules";
import { CONTRACT_YEARS_SOURCE as SOURCE } from "@/lib/player-value";

/** What the real roster data is, and what it can't tell the trade tools. */
export function DataNote() {
  return (
    <>
      Real 2026-27 salaries as of {readable(SOURCE.asOf)}, from{" "}
      <a href={SOURCE.url} className="underline">
        {SOURCE.name}
      </a>
      . Payroll includes money still owed to players a team has let go. We don&apos;t have signing
      dates, so we can&apos;t tell you if someone signed too recently to be traded.
    </>
  );
}
