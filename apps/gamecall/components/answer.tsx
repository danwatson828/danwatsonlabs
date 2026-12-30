import Link from "next/link";
import {
  choices,
  density,
  KICK_YARDS,
  label,
  LONGEST_KICK,
  other,
  type Action,
  type BreakEven,
  type Next,
  type Range,
  type Result,
  type Row,
  type Situation,
  type Summary,
} from "@dwl/gamecall-engine";
import { FILL, NAME, percent } from "@/lib/options";
import type { Shown } from "@/lib/use-answer";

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
  const all = rows.flatMap((r) => [r.win, ...(r.wins ?? []), ...(r.winRange ?? [])]);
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

/** Every option's 50 refits on one scale, as a hill each. The chosen one stands out. */
function Hills({ rows, axis, picked }: { rows: Row[]; axis: Axis; picked: Action }) {
  const xs = Array.from(
    { length: POINTS },
    (_, i) => axis.low + ((axis.high - axis.low) * i) / (POINTS - 1),
  );
  const last = (r: Row) => (r.action === picked ? 1 : 0);
  return (
    <div aria-hidden>
      <div className="relative h-28 border-b border-slot-border">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
        >
          {axis.ticks.map((t) => (
            <line
              key={t}
              x1={along(t, axis)}
              x2={along(t, axis)}
              y1={0}
              y2={100}
              stroke="var(--line)"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {[...rows]
            .sort((a, b) => last(a) - last(b))
            .map((row) => {
              if (!row.wins) return null;
              const line = density(row.wins, xs, (axis.high - axis.low) / 90, row.margin)
                .map((h, i) => `${(i / (POINTS - 1)) * 100},${100 - 94 * h}`)
                .join(" ");
              return (
                <g key={row.action} className="fade-in">
                  <polygon
                    points={`0,100 ${line} 100,100`}
                    fill={FILL[row.action]}
                    fillOpacity={last(row) ? 0.5 : 0.18}
                  />
                  <polyline
                    points={line}
                    fill="none"
                    stroke={FILL[row.action]}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}
        </svg>
      </div>
      <div className="relative mt-1 h-5 text-xs text-muted-foreground tabular-nums">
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
  );
}

function success(row: Row, kick: number) {
  if (row.success === null) return null;
  const often = `${percent(row.success)} of the time`;
  switch (row.action) {
    case "run":
    case "pass":
      return `First down ${often}`;
    case "go":
      return `Picks it up ${often}`;
    case "field_goal":
      return `${kick} yards, good ${often}${kick >= 60 ? ", probably more" : ""}`;
    case "onside":
      return `Gets the ball back ${often}`;
    default:
      return `Good ${often}`;
  }
}

const RESULT: Record<Result, (us: string, them: string) => string> = {
  touchdown: (us) => `${us} touchdown`,
  first_down: (us) => `${us} first down`,
  field_goal: () => "Kick is good",
  next_down: () => "Comes up short",
  turnover: (_, them) => `${them} ball`,
  return_touchdown: (_, them) => `${them} touchdown`,
  safety: (_, them) => `${them} safety`,
};
const VERB: Partial<Record<Action, string>> = {
  run: "runs",
  pass: "passes",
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
        If {label(s, s.ball)} {VERB[action]}
      </h3>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.result}>
            <strong className="font-display text-lg font-semibold text-ink tabular-nums">
              {percent(r.chance)}
            </strong>{" "}
            {RESULT[r.result](label(s, s.ball), label(s, other(s.ball)))}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm text-muted-foreground">
        The field shades where the ball could be next.
      </p>
    </div>
  );
}

/** How often the bold call has to work, and the nearest changes that put another option ahead. */
function Tipping({ shown, onChange }: { shown: Shown; onChange: (s: Situation) => void }) {
  const { breakEven, flips, stale, summary, warning } = shown;
  if (warning || !summary.rows[0]!.gapRange) return null;
  const list = flips ?? [];
  if (!breakEven && !flips) return null;
  return (
    <div className="mt-5 border-t pt-3">
      <h3 className="font-semibold text-ink">
        {flips ? "What would flip it?" : "How often it has to work"}
      </h3>
      {breakEven && <p className="mt-1">{needs(breakEven)}</p>}
      {list.length > 0 && (
        <>
          <ul className={`mt-2 grid gap-1 transition-opacity ${stale ? "opacity-50" : ""}`}>
            {list.map((f) => (
              <li key={f.change}>
                <button
                  type="button"
                  disabled={stale}
                  onClick={() => onChange(f.situation)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md bg-slot/50 px-3 text-left transition-colors hover:bg-slot"
                >
                  <span className="font-display text-lg font-semibold text-ink">{f.change}</span>
                  <span className="flex items-center gap-2 text-sm whitespace-nowrap">
                    <span
                      aria-hidden
                      className="size-2.5 rounded-full"
                      style={{ background: FILL[f.action] }}
                    />
                    {NAME[f.action]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted-foreground">
            Each changes one thing and keeps the rest. Tap to try it. Right at the tipping point,
            it&apos;s usually a close call.
          </p>
        </>
      )}
      {flips?.length === 0 && <p className="mt-1">No single change we tried flips it.</p>}
    </div>
  );
}

function needs({ action, versus, model, needs: bar }: BreakEven) {
  const it = action === "go" ? "Going for it" : "Going for two";
  const rival = NAME[versus].toLowerCase();
  if (bar <= 0) return `${it} is ahead even if it never works.`;
  if (bar >= 1) return `${it} wouldn't beat the ${rival} even if it always worked.`;
  return `${it} has to work ${percent(bar)} of the time to match the ${rival}. The model expects ${percent(model)}.`;
}

function standing(row: Row, summary: Summary) {
  if (!row.gapRange) return null;
  if (row.tooClose) return summary.rows.length > 2 ? "Too close" : null;
  // Run or pass isn't a recommendation, so neither is called best.
  if (row.usual !== null && row === summary.rows[0]) return null;
  // The two percentages already show the gap. The exact one is under "Exact numbers".
  return row === summary.rows[0] ? "Best" : null;
}

export function AnswerCard({
  shown,
  picked,
  onPick,
  onChange,
  share,
}: {
  shown: Shown;
  picked: Action;
  share: React.ReactNode;
  onPick: (action: Action) => void;
  onChange: (s: Situation) => void;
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
        {choices(situation.moment).map((action) => {
          const row = summary.rows.find((r) => r.action === action);
          // On fourth down a kick that's too long is worth saying. Earlier, nobody would ask.
          if (!row)
            return situation.moment !== 4 ? null : (
              <p key={action} className="px-2 py-2 text-sm text-muted-foreground">
                <span className="font-display text-xl font-semibold">{NAME[action]}</span>{" "}
                <span className="ml-1">
                  Too far: {kick} yards. The model stops at {LONGEST_KICK}.
                </span>
              </p>
            );
          return (
            <button
              key={action}
              type="button"
              aria-pressed={picked === action}
              onClick={() => onPick(action)}
              className={`block w-full rounded-lg px-2 py-2.5 text-left transition-colors ${picked === action ? "bg-slot" : "hover:bg-slot/50"}`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-2 font-display text-xl font-semibold whitespace-nowrap text-ink">
                  <span
                    aria-hidden
                    className="size-3 rounded-full"
                    style={{ background: FILL[action] }}
                  />
                  {NAME[action]}
                </span>
                <span className="text-sm whitespace-nowrap">
                  <span className="mr-2 text-muted-foreground">{standing(row, summary)}</span>
                  <strong className="font-display text-3xl leading-none font-bold text-ink tabular-nums">
                    {percent(row.win)}
                  </strong>{" "}
                  to win
                </span>
              </span>
              <span className="block text-sm text-muted-foreground">{success(row, kick)}</span>
            </button>
          );
        })}
      </div>
      {share}
      {summary.rows.some((r) => r.usual !== null) && (
        <p className="mt-3 text-sm text-muted-foreground">
          This is how each call has worked out on average, not advice. Coaches pick plays to fit the
          defense in front of them, and the data doesn&apos;t show it.
        </p>
      )}
      <Tipping shown={shown} onChange={onChange} />
      {chosen && <Endings action={picked} next={chosen} s={situation} />}
      {summary.rows[0]!.wins && (
        <div className="mt-5 border-t pt-3">
          <h3 className="font-semibold text-ink">How sure is the model?</h3>
          <p className="mt-1 mb-3 text-sm text-muted-foreground">
            Hills far apart make an easy call. Hills on top of each other are usually a close call.
          </p>
          <Hills rows={summary.rows} axis={axis} picked={picked} />
          <p className="mt-3 text-sm text-muted-foreground">
            We rebuilt it 50 times on reshuffled games, then spread the results out to allow for
            mistakes all 50 share. Each hill shows where that option&apos;s chance to win landed.
          </p>
          <Link
            href="/model"
            className="flex min-h-11 w-fit items-center font-semibold underline underline-offset-4 hover:text-ink"
          >
            See how it did on real games
          </Link>
        </div>
      )}
      {summary.rows[0]!.gapRange && <Numbers summary={summary} />}
    </>
  );
}

function Numbers({ summary }: { summary: Summary }) {
  const versions = summary.rows[0]!.wins!.length;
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
        The gray ranges are 90% ranges from {versions} versions of the model, each fitted to a
        reshuffled set of games, plus room for mistakes they all share. Options are compared inside
        each version, so two hills can overlap and still have a winner. A gap under 0.5 points, or a
        range that reaches zero, counts as too close.
      </p>
      {summary.label && (
        <p className="mt-2 text-sm text-muted-foreground">
          Came out best: {summary.rows.map((r) => `${NAME[r.action]} in ${r.best}`).join(", ")} of{" "}
          {versions}. The versions share mistakes, so even an option that always wins can be a close
          call.
        </p>
      )}
    </details>
  );
}
