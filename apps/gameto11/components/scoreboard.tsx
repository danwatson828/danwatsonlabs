/** The vintage scoreboard: names, score, and who has the ball. */
import type { Side } from "@dwl/gameto11-engine";
import type { Kit } from "@/lib/colors";

export function Scoreboard({
  names,
  score,
  ball,
  kits,
  note,
}: {
  names: { a: string; b: string };
  score: [number, number];
  ball: Side | null;
  kits: [Kit, Kit];
  note?: string;
}) {
  const side = (s: Side, i: 0 | 1) => (
    <div
      className={`flex min-w-0 flex-1 items-center gap-2 ${i ? "flex-row-reverse text-right" : ""}`}
    >
      <span
        aria-hidden
        className="h-8 w-1.5 shrink-0 rounded-full border border-board-muted"
        style={{ background: kits[i].jersey ?? "var(--accent)" }}
      />
      <span className="min-w-0">
        <span className="block truncate font-display text-xs text-board-muted sm:text-base">
          {names[s]}
        </span>
        <span
          aria-hidden
          className={`block text-xs font-bold text-board-text ${ball === s ? "" : "invisible"}`}
        >
          ● BALL
        </span>
      </span>
      <span className="font-display text-score tabular-nums text-board-text">{score[i]}</span>
    </div>
  );
  return (
    <div className="rounded-2xl border-[3px] border-ink bg-board px-3 py-2 shadow-[4px_4px_0_var(--ink)]">
      <div className="flex items-center gap-3">
        {side("a", 0)}
        <span aria-hidden className="font-display text-xs text-board-muted">
          TO 11
        </span>
        {side("b", 1)}
      </div>
      <p className="sr-only">
        {names.a} {score[0]}, {names.b} {score[1]}.{ball ? ` ${names[ball]} has the ball.` : ""}
      </p>
      {note && (
        <p className="mt-1 text-center font-display text-xs tracking-widest text-hot">{note}</p>
      )}
    </div>
  );
}
