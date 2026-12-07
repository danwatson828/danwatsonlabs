"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { daysBetween, KEY_DATES_2026_27, seasonPhase } from "@dwl/cba-rules";
import { daysLabel, useToday } from "@/components/countdown";

/** Always on screen: where the season is and how long until the deadline. */
export function DeadlineChip({ today: dataToday }: { today: string }) {
  const today = useToday(dataToday);
  const path = usePathname();
  const team = path.match(/^\/team\/([A-Z]{3})/)?.[1];
  const p = seasonPhase(KEY_DATES_2026_27, today);
  const deadline = KEY_DATES_2026_27.find((d) => d.id === "deadline")!;
  const n = daysBetween(today, deadline.date);
  return (
    <Link
      href={team ? `/team/${team}/calendar` : "/calendar"}
      className="ml-auto hidden shrink-0 items-center gap-2 rounded-full border bg-panel px-3 py-1 text-footer hover:border-ink sm:flex"
      title={p.label}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-court" />
      {n >= 0 ? (
        <span>
          Trade deadline <strong className="tabular-nums text-ink">{daysLabel(n)}</strong>
          <span className="text-muted-foreground"> · Feb 11</span>
        </span>
      ) : (
        <span className="text-ink">{p.label}</span>
      )}
    </Link>
  );
}
