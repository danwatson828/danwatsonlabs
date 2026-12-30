"use client";

import { useEffect, useState, type RefObject } from "react";
import { FILL, NAME, percent } from "@/lib/options";
import type { Shown } from "@/lib/use-answer";

/** How much of the answer has to be on screen before the bar gets out of its way, in pixels. */
const ENOUGH = 160;

/**
 * The answer in brief, along the bottom of a phone or tablet while the full one is off screen, so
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
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) =>
        setAway(
          entry!.isIntersecting ? null : entry!.boundingClientRect.top < 0 ? "above" : "below",
        ),
      { rootMargin: `0px 0px -${ENOUGH}px 0px` },
    );
    watch.observe(answer.current!);
    return () => watch.disconnect();
  }, [answer]);

  const ready = impossible || shown;
  return (
    <div
      className={`sticky bottom-0 z-20 -mx-4 mt-6 lg:hidden ${away && ready ? "" : "invisible"}`}
    >
      <button
        type="button"
        onClick={() => {
          answer.current?.focus({ preventScroll: true });
          answer.current?.scrollIntoView({ block: "start" });
        }}
        className="flex min-h-18 w-full items-center justify-between gap-3 border-t-2 border-accent bg-panel px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-left"
      >
        <span className="min-w-0">
          <span className="block font-display text-xl leading-tight font-bold text-ink">
            {impossible ? "That can't happen." : shown?.summary.headline}
          </span>
          {impossible ? (
            <span className="block text-sm">See what to change</span>
          ) : (
            <>
              {shown?.warning && (
                <span className="block text-sm font-semibold text-low">{shown.warning.title}</span>
              )}
              <span className="flex flex-wrap gap-x-3 text-sm tabular-nums">
                {shown?.summary.rows.map((r) => (
                  <span key={r.action} className="flex items-center gap-1 whitespace-nowrap">
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ background: FILL[r.action] }}
                    />
                    {NAME[r.action]} <strong className="text-ink">{percent(r.win)}</strong>
                  </span>
                ))}
              </span>
            </>
          )}
          <span className="sr-only">. Go to the full answer</span>
        </span>
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className={`size-5 shrink-0 text-accent ${away === "above" ? "rotate-180" : ""}`}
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
