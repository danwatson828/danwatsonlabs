"use client";

import { useEffect, useState } from "react";
import type { Situation } from "@dwl/gamecall-engine";
import { toLink } from "@/lib/link";

/** Opens the phone's share sheet. Where there isn't one, it copies the link. */
export function Share({ situation }: { situation: Situation }) {
  const link = toLink(situation);
  const [done, setDone] = useState<{ link: string; copied: boolean } | null>(null);
  const said = done?.link === link ? done : null;
  useEffect(() => {
    if (!done?.copied) return;
    const timer = setTimeout(() => setDone(null), 4000);
    return () => clearTimeout(timer);
  }, [done]);

  async function share() {
    const url = window.location.origin + link;
    if (typeof navigator.share === "function")
      try {
        return await navigator.share({ title: "Fourth Down", url });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // closed on purpose
      }
    const copied = await (async () => navigator.clipboard.writeText(url))().then(
      () => true,
      () => false,
    );
    setDone({ link, copied });
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => void share()}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-slot px-5 font-display text-lg font-semibold text-ink transition hover:bg-slot-stripe active:scale-95 sm:w-auto"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8" />
        </svg>
        {said?.copied ? "Link copied" : "Share this call"}
      </button>
      <span role="status" className="sr-only">
        {said?.copied ? "Link copied" : ""}
      </span>
      {said && !said.copied && (
        <label className="mt-2 block text-sm">
          Couldn&apos;t copy it for you. Here&apos;s the link:
          <input
            readOnly
            value={window.location.origin + link}
            onFocus={(e) => e.target.select()}
            className="mt-1 block h-11 w-full rounded-lg bg-slot px-3 text-base text-ink"
          />
        </label>
      )}
    </div>
  );
}
