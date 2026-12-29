import {
  ACTIONS,
  density,
  KICK_YARDS,
  LONGEST_KICK,
  other,
  type Action,
  type Next,
  type Range,
  type Result,
  type Row,
  type Situation,
  type Summary,
} from "@dwl/gamecall-engine";
import type { Shown } from "@/lib/use-answer";

const NAME: Record<Action, string> = { go: "Go for it", field_goal: "Field goal", punt: "Punt" };
const FILL: Record<Action, string> = {
  go: "var(--option-go)",
  field_goal: "var(--option-kick)",
  punt: "var(--option-punt)",
};

const percent = (p: number) =>
  p > 0 && p < 0.01 ? "<1%" : p < 1 && p > 0.99 ? ">99%" : `${Math.round(p * 100)}%`;
const signed = (p: number) => {
  const text = (p * 100).toFixed(1).replace("-0.0", "0.0");
  return text.startsWith("-") ? text.replace("-", "−") : text === "0.0" ? text : `+${text}`;
};
const spread = (r: Range, say: (p: number) => string) => [...new Set(r.map(say))].join(" to ");

const POINTS = 121;
interface Axis {
  low: number;
  high: number;
  ticks: number[];
}
/** One scale for all the curves, with round ticks. */
function axisFor(rows: Row[]): Axis {
  const all = rows.flatMap((r) => [r.win, ...(r.wins ?? [])]);
  const middle = (Math.min(...all) + Math.max(...all)) / 2;
  const reach = Math.max(0.05, ((Math.max(...all) - Math.min(...all)) / 2) * 1.2);
  const [low, high] = [middle - reach, middle + reach];
  const step = [0.02, 0.05, 0.1, 0.2].find((x) => (high - low) / x <= 5) ?? 0.25;
  const ticks = [];
  for (let t = Math.ceil(low / step) * step; t < high; t += step)
    if (
      t > -1e-9 &&
      t < 1 + 1e-9 &&
      (t - low) / (high - low) > 0.04 &&
      (high - t) / (high - low) > 0.04
    )
      ticks.push(t);
  return { low, high, ticks };
}
const along = (v: number, { low, high }: Axis) => ((v - low) / (high - low)) * 100;

/** How the 50 refits spread out over the chance of winning. */
function Curve({ row, axis }: { row: Row; axis: Axis }) {
  const xs = Array.from(
    { length: POINTS },
    (_, i) => axis.low + ((axis.high - axis.low) * i) / (POINTS - 1),
  );
  const top = row.wins && density(row.wins, xs, (axis.high - axis.low) / 90);
  const line = top?.map((h, i) => `${(i / (POINTS - 1)) * 100},${40 - 36 * h}`).join(" ");
  return (
    <div aria-hidden className="relative mt-1 h-10">
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-0 size-full">
        {axis.ticks.map((t) => (
          <line
            key={t}
            x1={along(t, axis)}
            x2={along(t, axis)}
            y1={0}
            y2={40}
            stroke="var(--line)"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {line && (
          <g className="fade-in">
            <polygon points={`0,40 ${line} 100,40`} fill={FILL[row.action]} fillOpacity={0.35} />
            <polyline
              points={line}
              fill="none"
              stroke={FILL[row.action]}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )}
      </svg>
      <span
        className="absolute bottom-0 size-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-panel transition-[left] duration-150"
        style={{ left: `${along(row.win, axis)}%`, background: FILL[row.action] }}
      />
    </div>
  );
}

function success(row: Row, kick: number) {
  if (row.success === null) return null;
  return row.action === "go"
    ? `Picks it up ${percent(row.success)} of the time`
    : `${kick} yards, good ${percent(row.success)} of the time`;
}

const RESULT: Record<Result, (us: string, them: string) => string> = {
  touchdown: (us) => `${us} touchdown`,
  first_down: (us) => `${us} first down`,
  field_goal: () => "Kick is good",
  turnover: (_, them) => `${them} ball`,
  return_touchdown: (_, them) => `${them} touchdown`,
  safety: (_, them) => `${them} safety`,
};
const VERB: Record<Action, string> = {
  go: "goes for it",
  field_goal: "tries the field goal",
  punt: "punts",
};
const ORDER = Object.keys(RESULT) as Result[];

/** What can happen on the chosen play. Endings under 1% are left out. */
function Endings({ action, next, s }: { action: Action; next: Next; s: Situation }) {
  const rows = next.results
    .filter((r) => r.chance >= 0.01)
    .sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result));
  return (
    <div className="mt-5 border-t pt-3">
      <h3 className="font-semibold text-ink">
        If {s.team[s.ball]} {VERB[action]}
      </h3>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.result}>
            <strong className="font-display text-lg font-semibold text-ink tabular-nums">
              {percent(r.chance)}
            </strong>{" "}
            {RESULT[r.result](s.team[s.ball], s.team[other(s.ball)])}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm text-muted-foreground">
        The field shades where the ball could be next.
      </p>
    </div>
  );
}

function standing(row: Row, summary: Summary) {
  if (!row.gapRange) return null;
  if (row.tooClose) return "Too close to separate";
  return row === summary.rows[0] ? "Best" : `${signed(row.gap)} points`;
}

export function AnswerCard({
  shown,
  picked,
  onPick,
}: {
  shown: Shown;
  picked: Action;
  onPick: (action: Action) => void;
}) {
  const { summary, warning, situation, next } = shown;
  const kick = situation.yardsToGoal + KICK_YARDS;
  const axis = axisFor(summary.rows);
  const chosen = next[picked];
  return (
    <>
      <h2 className="font-display text-verdict font-bold text-balance text-ink">
        {summary.headline}
      </h2>
      <p className="mt-2 text-pretty">{summary.detail}</p>
      {warning && (
        <div role="note" className="mt-4 rounded-md bg-low-soft px-3 py-2">
          <details>
            <summary className="font-semibold text-low">
              {warning.title}. Don&apos;t rely on this one.
            </summary>
            {warning.reasons.map((r) => (
              <p key={r} className="mt-2 text-sm">
                {r}
              </p>
            ))}
          </details>
        </div>
      )}
      <div
        role="group"
        aria-label="Chance to win with each option"
        className="-mx-2 mt-4 grid gap-1"
      >
        {ACTIONS.map((action) => {
          const row = summary.rows.find((r) => r.action === action);
          if (!row)
            return (
              <p key={action} className="px-2 py-2 text-sm text-muted-foreground">
                <span className="font-display text-xl font-semibold">{NAME[action]}</span>{" "}
                <span className="ml-1">
                  Too far: {kick} yards. The preview stops at {LONGEST_KICK}.
                </span>
              </p>
            );
          return (
            <button
              key={action}
              type="button"
              aria-pressed={picked === action}
              onClick={() => onPick(action)}
              className={`block w-full rounded-lg px-2 pt-2 pb-3 text-left transition-colors ${picked === action ? "bg-slot" : "hover:bg-slot/50"}`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-display text-xl font-semibold text-ink">{NAME[action]}</span>
                <span className="text-sm">
                  <span className="mr-2 text-muted-foreground">{standing(row, summary)}</span>
                  <strong className="font-display text-3xl leading-none font-bold text-ink tabular-nums">
                    {percent(row.win)}
                  </strong>{" "}
                  to win
                </span>
              </span>
              <span className="block text-sm text-muted-foreground">
                {success(row, kick)}
                {action === "field_goal" && kick >= 60 && ", probably more"}
              </span>
              <Curve row={row} axis={axis} />
            </button>
          );
        })}
        <div aria-hidden className="relative mx-2 h-5 text-xs text-muted-foreground tabular-nums">
          {axis.ticks.map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2"
              style={{ left: `${along(t, axis)}%` }}
            >
              {percent(t)}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Chance to win. A wider curve means the model is less sure.
      </p>
      {chosen && <Endings action={picked} next={chosen} s={situation} />}
      {summary.rows[0]!.gapRange && <Numbers summary={summary} />}
    </>
  );
}

function Numbers({ summary }: { summary: Summary }) {
  return (
    <details className="mt-5 border-t pt-3">
      <summary className="font-semibold text-ink">Exact numbers</summary>
      <table className="mt-3 w-full text-left text-sm tabular-nums">
        <thead className="text-muted-foreground">
          <tr>
            <th className="py-1 font-medium">Option</th>
            <th className="py-1 font-medium">To win</th>
            <th className="py-1 font-medium">Against</th>
          </tr>
        </thead>
        <tbody>
          {summary.rows.map((r) => (
            <tr key={r.action} className="border-t align-top">
              <th scope="row" className="py-2 pr-2 font-semibold text-ink">
                {NAME[r.action]}
              </th>
              <td className="py-2 pr-2">
                {(r.win * 100).toFixed(1)}%
                <span className="block text-muted-foreground">{spread(r.winRange!, percent)}</span>
              </td>
              <td className="py-2">
                {signed(r.gap)} points, {NAME[r.versus].toLowerCase()}
                <span className="block text-muted-foreground">{spread(r.gapRange!, signed)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-sm text-muted-foreground">
        The gray ranges hold 90% of 50 versions of the model, each fitted to a reshuffled set of
        games. Options are compared inside each version, so two curves can overlap and still have a
        winner. A gap under 0.5 points, or a range that crosses zero, counts as too close.
      </p>
    </details>
  );
}
