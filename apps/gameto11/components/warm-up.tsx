"use client";
/**
 * The warm-up: each bar is a real stage of the work, filled by the engine's own progress. The
 * bars fill one after another, each taking at least a moment even when the numbers are quick,
 * so the intro plays in order: warm-up, then the tale of the tape, then the check.
 */
import { useEffect, useRef, useState } from "react";
import { STAGES, type Stage } from "@/lib/messages";

/** The least time a bar takes to fill. */
const BAR_MS = 600;

export function WarmUp({
  progress,
  names,
  reduced,
  onShown,
  onSkip,
}: {
  progress: Record<Stage, number>;
  names: { a: string; b: string };
  reduced: boolean;
  /** Called once every bar is full. */
  onShown: () => void;
  /** Jumps to the check; left out once the intro is over. */
  onSkip?: () => void;
}) {
  const real = useRef(progress);
  useEffect(() => {
    real.current = progress;
  }, [progress]);
  const told = useRef(false);
  const [shown, setShown] = useState<Record<Stage, number>>(
    () => Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<Stage, number>,
  );
  useEffect(() => {
    let last = performance.now();
    const t = setInterval(() => {
      const now = performance.now();
      const step = reduced ? 1 : (now - last) / BAR_MS;
      last = now;
      setShown((s) => {
        // Only the first bar that isn't full moves, toward where the engine really is.
        const at = STAGES.find((x) => s[x.id] < 1);
        if (!at) return s;
        return { ...s, [at.id]: Math.min(real.current[at.id], s[at.id] + step) };
      });
    }, 40);
    return () => clearInterval(t);
  }, [reduced]);
  const done = STAGES.every((s) => shown[s.id] >= 1);
  useEffect(() => {
    if (done && !told.current) {
      told.current = true;
      onShown();
    }
  }, [done, onShown]);

  const current = STAGES.find((s) => shown[s.id] < 1) ?? STAGES[STAGES.length - 1]!;
  return (
    <section aria-labelledby="warmup" className="cel mx-auto max-w-md p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="warmup" className="font-display text-title text-ink">
          Warming up
        </h2>
        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="text-sm font-bold text-muted-foreground underline underline-offset-2 hover:text-ink"
          >
            Skip intro
          </button>
        )}
      </div>
      <p className="mt-1 text-sm">
        {names.a} and {names.b} get loose while the numbers run.
      </p>
      <p className="sr-only" aria-live="polite">
        {current.label}
      </p>
      <ol className="mt-4 space-y-3">
        {STAGES.map((s) => {
          const p = shown[s.id];
          return (
            <li key={s.id}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-sm text-ink">{s.label}</span>
                <span className="text-xs font-bold tabular-nums text-muted-foreground">
                  {p >= 1 ? "Done" : `${Math.round(p * 100)}%`}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={s.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(p * 100)}
                className="mt-1 h-3 overflow-hidden rounded-full border-2 border-ink bg-slot"
              >
                <div className="h-full bg-hot" style={{ width: `${p * 100}%` }} />
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{s.detail}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** "Check up!": the ball is checked. It pops up over the page, then docks as the play button. */
export function CheckUp({ reduced }: { reduced: boolean }) {
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-ink/50 px-6"
    >
      <p
        className={`cel bg-board px-8 py-5 text-center font-display text-hero tracking-wide text-board-text [-webkit-text-stroke:2px_var(--ink)] ${reduced ? "" : "animate-check-up"}`}
      >
        Check up!
      </p>
    </div>
  );
}

/**
 * After the check, the game waits for a tap: the matchup above is there to look over for as long
 * as anyone wants. The button stays at the bottom of the screen while they scroll.
 */
export function TipOff({
  onGo,
  waiting,
  reduced,
}: {
  onGo: () => void;
  /** Tapped before the numbers are done: the game starts as soon as they are. */
  waiting: boolean;
  reduced: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div className="pointer-events-none sticky bottom-4 z-40 flex justify-center pt-2">
      <button
        ref={ref}
        type="button"
        onClick={onGo}
        disabled={waiting}
        className={`cel pointer-events-auto bg-board px-7 py-3 text-center text-board-text shadow-[4px_4px_0_var(--ink)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none ${reduced ? "" : "animate-bounce-in"}`}
      >
        <span className="block font-display text-title tracking-wide [-webkit-text-stroke:1px_var(--ink)]">
          Check up!
        </span>
        <span className="block text-sm font-bold text-board-muted">
          {waiting ? "Warming up…" : "Tap to play ▸"}
        </span>
      </button>
    </div>
  );
}
