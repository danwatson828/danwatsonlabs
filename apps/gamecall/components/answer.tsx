import {
  KICK_YARDS,
  LONGEST_KICK,
  points,
  situationText,
  type Action,
  type Range,
  type Row,
} from "@dwl/gamecall-engine";
import type { Shown } from "@/lib/use-answer";

const NAME: Record<Action, string> = { go: "Go for it", field_goal: "Field goal", punt: "Punt" };
const OTHER: Record<Action, string> = {
  go: "going for it",
  field_goal: "a field goal",
  punt: "a punt",
};

const percent = (p: number) =>
  p > 0 && p < 0.01 ? "under 1%" : p < 1 && p > 0.99 ? "over 99%" : `${Math.round(p * 100)}%`;
const signed = (p: number) => {
  const text = (p * 100).toFixed(1).replace("-0.0", "0.0");
  return text.startsWith("-") ? text.replace("-", "−") : text === "0.0" ? text : `+${text}`;
};

/** The gap's range as a bar around zero. Every row shares one scale. The words beside it say the
 * same thing, so it's hidden from screen readers. */
function Band({ range, gap, reach }: { range: Range; gap: number; reach: number }) {
  const x = (v: number) => `${50 + (50 * v) / reach}%`;
  return (
    <div aria-hidden className="relative mt-1 h-6">
      <div className="absolute inset-x-0 top-1/2 border-t border-slot-border" />
      <div className="absolute inset-y-0 left-1/2 border-l-2 border-ink" />
      <div
        className="absolute top-1.5 h-3 min-w-0.5 rounded-sm border border-accent bg-accent-soft"
        style={{ left: x(range[0]), right: `calc(100% - ${x(range[1])})` }}
      />
      <div
        className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-accent"
        style={{ left: x(gap) }}
      />
    </div>
  );
}

function OptionRow({ row, reach, kick }: { row: Row; reach: number; kick: number }) {
  return (
    <li className="border-t py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lead font-semibold text-ink">{NAME[row.action]}</h3>
        <p className="text-right">
          <span className="text-lead font-semibold text-ink tabular-nums">{percent(row.win)}</span>{" "}
          to win
        </p>
      </div>
      <div className="flex justify-between gap-3 text-sm text-muted-foreground">
        <p>
          {row.success !== null &&
            (row.action === "go"
              ? `Converts ${percent(row.success)} of the time`
              : `${kick} yards, good ${percent(row.success)}`)}
        </p>
        {row.winRange && (
          <p className="shrink-0 tabular-nums">
            range {[...new Set(row.winRange.map(percent))].join(" to ")}
          </p>
        )}
      </div>
      <p className="mt-2 text-sm">
        <strong className="font-semibold text-ink tabular-nums">{signed(row.gap)} points</strong>{" "}
        against {OTHER[row.versus]}.
        {row.tooClose && <span className="font-semibold text-ink"> Too close to separate.</span>}
      </p>
      {row.gapRange && (
        <p className="text-sm text-muted-foreground tabular-nums">
          range {signed(row.gapRange[0])} to {signed(row.gapRange[1])} points
        </p>
      )}
      {row.gapRange && <Band range={row.gapRange} gap={row.gap} reach={reach} />}
      {row.action === "field_goal" && kick >= 60 && (
        <p className="mt-1 text-sm">Kicks this long are probably better than shown.</p>
      )}
    </li>
  );
}

export function AnswerCard({ shown }: { shown: Shown }) {
  const { summary, warning, situation } = shown;
  const kick = situation.yardsToGoal + KICK_YARDS;
  const reach =
    1.05 * Math.max(0.01, ...summary.rows.flatMap((r) => (r.gapRange ?? []).map(Math.abs)));
  const ranged = summary.rows[0]!.gapRange !== null;
  return (
    <>
      <p className="text-sm text-muted-foreground">{situationText(situation)}</p>
      <h2 className="mt-1 font-serif text-subheading text-ink">{summary.headline}</h2>
      <p className="mt-1">{summary.detail}</p>
      {warning && (
        <div role="note" className="mt-3 rounded-md border-2 border-low bg-low-soft px-3 py-2">
          <p className="font-semibold text-ink">
            <span aria-hidden>⚠ </span>
            {warning.title}
          </p>
          {warning.reasons.map((r) => (
            <p key={r} className="mt-1 text-sm">
              {r}
            </p>
          ))}
        </div>
      )}
      <ul className="mt-4">
        {summary.rows.map((row) => (
          <OptionRow key={row.action} row={row} reach={reach} kick={kick} />
        ))}
        {kick > LONGEST_KICK && (
          <li className="border-t py-4">
            <h3 className="text-lead font-semibold text-ink">Field goal</h3>
            <p className="text-sm">
              Not offered. It would be {kick} yards, and the preview stops at {LONGEST_KICK}.
            </p>
          </li>
        )}
      </ul>
      {ranged && (
        <p className="border-t pt-3 text-sm text-muted-foreground">
          A point is one percentage point of win probability. Ranges hold 90% of 50 refits on
          reshuffled games. On the bars, the line in the middle is zero: right of it is better than
          the option it&apos;s compared with. Under {points(0.005)}, or a range that includes zero,
          counts as too close.
        </p>
      )}
    </>
  );
}
