"use client";

import { useSyncExternalStore } from "react";
import { daysBetween } from "@dwl/cba-rules";

/**
 * Days to a date, counted from the reader's own today. The server renders from the data's date
 * (`fallback`); the browser swaps in its date after hydration, so a page built last week still
 * counts down correctly.
 */

const pad = (n: number) => String(n).padStart(2, "0");
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const subscribe = () => () => {};

export function useToday(fallback: string) {
  return useSyncExternalStore(subscribe, localToday, () => fallback);
}

export const daysLabel = (n: number) =>
  n > 1 ? `${n} days` : n === 1 ? "tomorrow" : n === 0 ? "today" : "passed";

export function DaysTo({ date, fallback }: { date: string; fallback: string }) {
  const today = useToday(fallback);
  return <>{daysLabel(daysBetween(today, date))}</>;
}
