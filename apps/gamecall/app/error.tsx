"use client";

/** Anything a page didn't expect. */
export default function PageError({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="min-h-80">
      <h1 className="mt-4 font-display text-verdict font-bold text-balance text-ink">
        Something broke on this page.
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-pretty">It&apos;s our mistake, not yours.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 min-h-11 rounded-lg bg-accent px-5 font-display text-lg font-semibold text-accent-foreground"
      >
        Try again
      </button>
    </div>
  );
}
