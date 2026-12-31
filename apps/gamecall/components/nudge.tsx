"use client";

import { useEffect, useRef } from "react";

/** How long a press has to last before it repeats, and how fast it then goes, in milliseconds. */
const HOLD = 350;
const REPEAT = 80;

/** One step per tap. Holding it down keeps going. */
export function Step(p: {
  label: string;
  onStep: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  // Each repeat steps from the newest value, not the one there was when the press began.
  const step = useRef(p.onStep);
  useEffect(() => {
    step.current = p.onStep;
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const repeated = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  function again() {
    repeated.current = true;
    step.current();
    timer.current = setTimeout(again, REPEAT);
  }
  function down() {
    repeated.current = false;
    clearTimeout(timer.current);
    timer.current = setTimeout(again, HOLD);
  }
  const stop = () => clearTimeout(timer.current);
  return (
    <button
      type="button"
      aria-label={p.label}
      onPointerDown={down}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // The click that ends a hold isn't one more step. A key press has no detail.
        if (e.detail === 0 || !repeated.current) p.onStep();
      }}
      className={`shrink-0 touch-manipulation leading-none transition-colors select-none ${p.className ?? "w-13 bg-slot text-2xl text-ink hover:bg-slot-stripe active:bg-slot-stripe md:w-10"}`}
    >
      {p.children}
    </button>
  );
}

/** A value with a button on each side for one step down or up. */
export function Nudge(p: {
  text: React.ReactNode;
  less: string;
  more: string;
  onStep: (by: -1 | 1) => void;
}) {
  return (
    <div className="flex h-12 min-w-0 grow border border-slot-border bg-background md:h-11">
      <Step label={p.less} onStep={() => p.onStep(-1)}>
        −
      </Step>
      <span className="grid min-w-0 grow place-items-center text-lg font-semibold whitespace-nowrap text-ink tabular-nums md:text-base">
        {p.text}
      </span>
      <Step label={p.more} onStep={() => p.onStep(1)}>
        +
      </Step>
    </div>
  );
}
