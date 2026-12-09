/**
 * The final score, drawn like the share card (app/og/route.tsx): names in their jersey colors and
 * the score. What a friend sees first in the post is what the player sees first here.
 */
import type { Side } from "@dwl/gameto11-engine";
import type { Kit } from "@/lib/colors";

export function FinalBoard({
  names,
  score,
  winner,
  kits,
}: {
  names: { a: string; b: string };
  score: [number, number];
  winner: Side;
  kits: [Kit, Kit];
}) {
  const side = (s: Side, i: 0 | 1) => {
    const tone = winner === s ? "text-board-text" : "text-board-muted";
    return (
      <div className="flex min-w-0 flex-1 flex-col items-center">
        <span
          className={`max-w-full text-center font-display leading-tight break-words ${tone} ${
            names[s].length > 10 ? "text-base sm:text-xl" : "text-xl sm:text-2xl"
          }`}
        >
          {names[s]}
        </span>
        <span
          className="mt-1.5 h-2.5 w-3/5 rounded-full border-2 border-board-muted"
          style={{ background: kits[i].jersey ?? "var(--accent)" }}
        />
        <span className={`mt-1 font-display text-[4.75rem] leading-none tabular-nums ${tone}`}>
          {score[i]}
        </span>
      </div>
    );
  };
  return (
    <section
      aria-label={`Final score: ${names.a} ${score[0]}, ${names.b} ${score[1]}.`}
      className="animate-bounce-in rounded-3xl border-4 border-ink bg-board px-3 pt-4 pb-3 shadow-[6px_6px_0_var(--ink)]"
    >
      <div aria-hidden className="flex items-end gap-1">
        {side("a", 0)}
        <span className="pb-5 font-display text-4xl text-board-muted">–</span>
        {side("b", 1)}
      </div>
      <p aria-hidden className="mt-1 text-center font-display text-sm tracking-[0.3em] text-pop">
        FINAL
      </p>
    </section>
  );
}
