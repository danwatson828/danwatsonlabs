"use client";

import { useSyncExternalStore } from "react";

// Today on the Eastern calendar, the one the league dates games by.
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const never = () => () => {};

/**
 * "results through Dec 6", and how old that is once it's more than a day: the page is built
 * once a day, so on a day the refresh didn't run, it says so instead of passing for live.
 */
export function Freshness({ asOf, label }: { asOf: string; label: string }) {
  // Undefined on the server: the age shows only once the browser knows today's date.
  const now = useSyncExternalStore(never, today, () => undefined);
  const days = now
    ? Math.round((Date.parse(`${now}T12:00:00Z`) - Date.parse(`${asOf}T12:00:00Z`)) / 86_400_000)
    : 0;
  return (
    <>
      results through {label}
      {days > 1 && (
        <span className="ml-1.5 rounded-sm bg-low-soft px-1 text-low normal-case">
          {days} days old
        </span>
      )}
    </>
  );
}
