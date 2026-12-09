"use client";
/** The warm-up: each bar is a real stage of the work, filled by the engine's own progress. */
import { STAGES, type Stage } from "@/lib/messages";

export function WarmUp({
  progress,
  names,
}: {
  progress: Record<Stage, number>;
  names: { a: string; b: string };
}) {
  const current = STAGES.find((s) => progress[s.id] < 1) ?? STAGES[STAGES.length - 1]!;
  return (
    <section aria-labelledby="warmup" className="cel mx-auto max-w-md p-4">
      <h2 id="warmup" className="font-display text-title text-ink">
        Warming up
      </h2>
      <p className="mt-1 text-sm">
        {names.a} and {names.b} get loose while the numbers run.
      </p>
      <p className="sr-only" aria-live="polite">
        {current.label}
      </p>
      <ol className="mt-4 space-y-3">
        {STAGES.map((s) => {
          const p = progress[s.id];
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
                <div
                  className="h-full bg-hot transition-[width] duration-300 ease-out"
                  style={{ width: `${p * 100}%` }}
                />
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{s.detail}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
