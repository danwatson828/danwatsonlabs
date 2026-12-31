"use client";

import { useEffect, useState, type RefObject } from "react";
import { NAME, percent } from "@/lib/options";
import type { Shown } from "@/lib/use-answer";

/** How much of the answer has to be on screen before the bar gets out of its way, in pixels. */
const ENOUGH = 160;

/** The answer in two lines, for wherever the full one is out of view. */
export function Brief({ shown, impossible }: { shown: Shown | null; impossible: string | null }) {
  return (
    <>
      <span className="block text-lg leading-tight font-extrabold text-ink">
        {impossible ? "That can't happen." : shown?.summary.headline}
      </span>
      {impossible ? (
        <span className="block text-sm">{impossible}</span>
      ) : (
        <>
          {shown?.warning && (
            <span className="block text-sm font-semibold text-low">{shown.warning.title}</span>
          )}
          <span className="flex flex-wrap gap-x-2.5 text-[0.8125rem] tabular-nums sm:text-sm">
            {shown?.summary.rows.map((r) => (
              <span key={r.action} className="whitespace-nowrap">
                {NAME[r.action]} <strong className="text-ink">{percent(r.win)}</strong>
              </span>
            ))}
          </span>
        </>
      )}
    </>
  );
}

/**
 * The answer in brief, along the bottom of the screen while the full one is out of view, so
 * every control shows what it did. Sticky, so it comes to rest above the footer and never hides it.
 */
export function AnswerBar({
  shown,
  impossible,
  answer,
}: {
  shown: Shown | null;
  impossible: boolean;
  answer: RefObject<HTMLElement | null>;
}) {
  const [away, setAway] = useState<"above" | "below" | null>(null);
  const ready = impossible || shown !== null;
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) =>
        setAway(
          entry!.isIntersecting ? null : entry!.boundingClientRect.top < 0 ? "above" : "below",
        ),
      { rootMargin: `0px 0px -${ENOUGH}px 0px` },
    );
    // The headline and the options, not the notes under them: those can fill a phone on their own.
    watch.observe(answer.current!.querySelector("[data-verdict]") ?? answer.current!);
    return () => watch.disconnect();
  }, [answer, impossible, ready]);

  return (
    <div className={`sticky bottom-0 z-20 -mx-4 mt-6 ${away && ready ? "" : "invisible"}`}>
      <button
        type="button"
        onClick={() => {
          answer.current?.focus({ preventScroll: true });
          answer.current?.scrollIntoView({ block: "start" });
        }}
        className="flex min-h-18 w-full items-center justify-between gap-3 border-t-3 border-ink bg-background px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-left"
      >
        <span className="min-w-0">
          <Brief shown={shown} impossible={impossible ? "See what to change" : null} />
          <span className="sr-only">. Go to the full answer</span>
        </span>
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className={`size-5 shrink-0 text-ink ${away === "above" ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
    </div>
  );
}
