"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

/**
 * More about a number or a word, on hover, focus or tap. It opens under what it explains, or above
 * it near the bottom of the screen. Escape, a tap elsewhere or scrolling the page closes it.
 */
export function Tip({
  children,
  content,
  label,
  wide = false,
  underline = true,
}: {
  children: ReactNode;
  content: ReactNode;
  /** What a screen reader hears for the button, if the visible text isn't enough. */
  label?: string;
  wide?: boolean;
  underline?: boolean;
}) {
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const [pinned, setPinned] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const open = place !== null;
  const setOpen = (on: boolean) => {
    const box = ref.current?.getBoundingClientRect();
    if (!on || !box) return setPlace(null);
    // Fixed, so a scrolling table can't clip it. Below the word unless that's off the screen.
    const width = Math.min(wide ? 320 : 256, window.innerWidth - 24);
    const left = Math.max(12, Math.min(box.left, window.innerWidth - width - 12));
    const below = box.top < window.innerHeight * 0.55;
    setPlace(
      below
        ? { left, width, top: box.bottom + 8 }
        : { left, width, bottom: window.innerHeight - box.top + 8 },
    );
  };

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setPlace(null);
      setPinned(false);
    };
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    // The page moving would leave it behind; its own list scrolling is fine.
    const scrolled = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", scrolled, { capture: true, passive: true });
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", scrolled, { capture: true });
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      className="relative inline-block"
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && !pinned && setOpen(false)}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        aria-label={label}
        onClick={() => {
          setPinned(!pinned || !open);
          setOpen(!pinned || !open);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => !pinned && setOpen(false)}
        className={`cursor-help text-left focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${underline ? "underline decoration-subtle decoration-dotted underline-offset-4" : ""}`}
      >
        {children}
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          style={place}
          className="fixed z-50 block rounded-card border bg-background p-4 text-left text-footer font-normal whitespace-normal text-body shadow-lg"
        >
          {content}
        </span>
      )}
    </span>
  );
}
