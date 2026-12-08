"use client";

import { useId, useRef, useState } from "react";

export interface View {
  id: string;
  label: React.ReactNode;
  /** Server-rendered content; every view is rendered and the others are hidden. */
  content: React.ReactNode;
}

/**
 * Related views in one place: a row of tabs over the content, so a page shows one thing at a
 * time instead of a long scroll. The tab row sticks under the header while the view scrolls.
 * Arrow keys move between tabs. Hidden views stay in the page, so their state is kept.
 */
export function ViewTabs({
  views,
  label,
  initial,
  value,
  onChange,
  className = "",
}: {
  views: View[];
  /** What the group is, for screen readers. */
  label: string;
  initial?: string;
  /** Controlled: the view on screen, and what to call when the user picks another. */
  value?: string;
  onChange?: (id: string) => void;
  className?: string;
}) {
  const [own, setOwn] = useState(initial ?? views[0]?.id);
  const on = value ?? own;
  const setOn = (id: string) => {
    setOwn(id);
    onChange?.(id);
  };
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number) => {
    const j = (i + views.length) % views.length;
    setOn(views[j]!.id);
    refs.current[j]?.focus();
  };
  return (
    <div className={`flex min-w-0 flex-col gap-3 ${className}`}>
      <div
        role="tablist"
        aria-label={label}
        className="sticky top-[calc(3rem+1px)] z-10 -mx-3 flex gap-1 overflow-x-auto border-b [scrollbar-width:none] bg-background/95 px-3 backdrop-blur md:static md:mx-0 md:bg-transparent md:px-0 md:backdrop-blur-none"
      >
        {views.map((v, i) => (
          <button
            key={v.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-${v.id}-tab`}
            aria-controls={`${base}-${v.id}`}
            aria-selected={on === v.id}
            tabIndex={on === v.id ? 0 : -1}
            onClick={() => setOn(v.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") move(i + 1);
              if (e.key === "ArrowLeft") move(i - 1);
            }}
            className="-mb-px shrink-0 whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-link font-semibold text-muted-foreground hover:text-ink aria-selected:border-court aria-selected:text-ink"
          >
            {v.label}
          </button>
        ))}
      </div>
      {views.map((v) => (
        <div
          key={v.id}
          role="tabpanel"
          id={`${base}-${v.id}`}
          aria-labelledby={`${base}-${v.id}-tab`}
          hidden={on !== v.id}
          className="flex min-w-0 flex-col gap-3"
        >
          {v.content}
        </div>
      ))}
    </div>
  );
}
