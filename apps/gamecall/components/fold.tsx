"use client";

import { useId, useState, type Ref } from "react";

/**
 * A panel that starts closed on a phone and is always open on a wider screen. CSS decides which, so
 * nothing jumps on load. While it's closed the body isn't displayed, so it can't be focused or read.
 */
export function Fold({
  title,
  about,
  className,
  bodyClass = "",
  body,
  children,
}: {
  title: string;
  /** What's inside, for someone deciding whether to open it. */
  about: string;
  /** For wider screens. On a phone it is always a ruled row. */
  className: string;
  /** Room held for what's still loading, so opening it doesn't move the page twice. */
  bodyClass?: string;
  body?: Ref<HTMLDivElement>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section
      aria-label={title}
      className={`border-t border-ink max-md:border-b-0 md:border-t-3 md:pt-3 ${className}`}
    >
      <h2 className="text-section font-extrabold text-ink">
        <span className="hidden md:inline">{title}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="flex min-h-16 w-full items-center justify-between gap-3 py-2.5 text-left md:hidden"
        >
          <span>
            {title}
            <span className="block font-sans text-sm font-normal text-muted-foreground">
              {about}
            </span>
          </span>
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className={`size-5 shrink-0 text-ink transition-transform ${open ? "rotate-180" : ""}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h2>
      <div
        id={id}
        ref={body}
        className={`max-md:pb-6 md:block ${bodyClass} ${open ? "" : "hidden"}`}
      >
        {children}
      </div>
    </section>
  );
}
