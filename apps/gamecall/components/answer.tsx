import { useMemo } from "react";
import Link from "next/link";
import {
  choices,
  KICK_YARDS,
  label,
  LONGEST_KICK,
  other,
  type Action,
  type BreakEven,
  type Next,
  type Range,
  type Result,
  shapeOf,
  type Row,
  type Shape,
  type Situation,
  type Summary,
} from "@dwl/gamecall-engine";
import { NAME, percent } from "@/lib/options";
import type { Shown } from "@/lib/use-answer";

const signed = (p: number) => {
  const text = (p * 100).toFixed(1).replace("-0.0", "0.0");
  return text.startsWith("-") ? text.replace("-", "−") : text === "0.0" ? text : `+${text}`;
};
/** Points of a chance, for a sentence that has said which way. */
const plain = (p: number) => (p * 100).toFixed(1);
const spread = (r: Range, say: (p: number) => string) => [...new Set(r.map(say))].join(" to ");

/** "54% to 59%". A range that ends at 0% or 100% and starts right beside it is just "<1%" or ">99%". */
const rangeText = (r: Range) =>
  spread(r, percent).replace(">99% to 100%", ">99%").replace("0% to <1%", "<1%");

interface Axis {
  low: number;
  high: number;
  ticks: number[];
}
/** One scale for all the options, with round ticks. Never far past 0% or 100%. */
function axisFor(rows: Row[], shapes: Map<Action, Shape>): Axis {
  const all = rows.flatMap((r) => [
    r.win,
    ...(r.winRange ?? []),
    ...(shapes.get(r.action)?.points.map(([chance]) => chance) ?? []),
  ]);
  const middle = (Math.min(...all) + Math.max(...all)) / 2;
  const reach = Math.max(0.05, ((Math.max(...all) - Math.min(...all)) / 2) * 1.04);
  const edge = reach * 0.06;
  const low = Math.max(-edge, Math.min(middle - reach, 1 + edge - 2 * reach));
  const high = low + 2 * reach;
  const step = [0.02, 0.05, 0.1, 0.2].find((x) => (high - low) / x <= 4) ?? 0.25;
  const ticks = [];
  for (let t = Math.ceil(low / step) * step; t < high; t += step)
    if (
      t > -1e-9 &&
      t < 1 + 1e-9 &&
      (t - low) / (high - low) > 0.02 &&
      (high - t) / (high - low) > 0.02
    )
      ticks.push(t);
  return { low, high, ticks };
}
const along = (v: number, { low, high }: Axis) => ((v - low) / (high - low)) * 100;

/** Whether the page stands behind this option. Color says so, and only a label earns it. */
const backed = (row: Row, summary: Summary) =>
  summary.label !== null && (row === summary.rows[0] || row.tooClose);

/**
 * One option on the scale they all share: how sure the model is as a curve, darker inside the 90%
 * range, with the range marked under it and a line at the estimate. Without a shape, the range is
 * a flat dashed band: a neat curve would look surer than the warning beside it.
 */
function Plot(p: { row: Row; shape: Shape | undefined; axis: Axis; strong: boolean }) {
  const { row, shape, axis, strong } = p;
  const x = (chance: number) => along(chance, axis);
  const line = strong ? "bg-accent" : "bg-muted-foreground";
  const area = (points: Shape["points"]) => {
    if (points.length < 2) return "";
    const top = points.map(([chance, h]) => `${x(chance).toFixed(2)},${(98 - 96 * h).toFixed(2)}`);
    return `${x(points[0]![0])},100 ${top.join(" ")} ${x(points.at(-1)![0])},100`;
  };
  const range = row.winRange;
  return (
    <span aria-hidden className="relative block h-15">
      {axis.ticks.map((t) => (
        <span
          key={t}
          className={`absolute inset-y-0 w-px ${Math.abs(t - 0.5) < 1e-6 ? "bg-ink" : "bg-border"}`}
          style={{ left: `${x(t)}%` }}
        />
      ))}
      {range && shape && (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={`fade-in absolute inset-x-0 top-1 h-11 w-full overflow-visible ${strong ? "fill-accent stroke-accent" : "fill-muted-foreground stroke-muted-foreground"}`}
        >
          <polygon stroke="none" fillOpacity={0.12} points={area(shape.points)} />
          <polygon
            stroke="none"
            fillOpacity={0.26}
            points={area(shape.points.filter(([c]) => c >= range[0] && c <= range[1]))}
          />
          <polyline
            fill="none"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            points={area(shape.points).split(" ").slice(1, -1).join(" ")}
          />
        </svg>
      )}
      {range && (
        <span
          className={`fade-in absolute ${shape ? `bottom-1.5 h-2 border-x-2 ${strong ? "border-accent" : "border-muted-foreground"}` : "inset-y-3.5 border border-dashed border-muted-foreground bg-panel"}`}
          style={{ left: `${x(range[0])}%`, right: `${100 - x(range[1])}%` }}
        >
          {shape && <span className={`absolute inset-x-0 top-0.75 h-0.5 ${line}`} />}
        </span>
      )}
      <span
        className={`absolute w-0.75 -translate-x-1/2 ${range && !shape ? "inset-y-2" : "top-1 bottom-1"} ${line}`}
        style={{ left: `${x(row.win)}%` }}
      />
    </span>
  );
}

function success(row: Row, kick: number) {
  if (row.success === null) return null;
  const often = percent(row.success);
  switch (row.action) {
    case "run":
    case "pass":
      return `First down ${often}`;
    case "go":
      return `Works ${often}`;
    case "field_goal":
      return `${kick} yards, ${often}${kick >= 60 ? ", probably more" : ""}`;
    case "onside":
      return `Gets it back ${often}`;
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
    <div>
      <h3 className="text-lg font-bold text-ink">
        If {label(s, s.ball)} {VERB[action]}
      </h3>
      <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.result}>
            <strong className="block text-2xl leading-tight font-extrabold text-ink tabular-nums">
              {percent(r.chance)}
            </strong>
            {RESULT[r.result](label(s, s.ball), label(s, other(s.ball)))}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">
        The field shades where the ball could be next.
      </p>
    </div>
  );
}

/** How often the bold call has to work, against how often it should. Both are chances out of 100. */
function Scale({ needs, model }: { needs: number; model: number }) {
  // Pulled back by as much as it's along, a label never leaves the scale.
  const place = (p: number) => ({ left: `${p * 100}%`, translate: `-${p * 100}%` });
  const enough = model >= needs;
  return (
    <div
      aria-hidden
      className="mt-2 flex items-center gap-2 text-[0.8125rem] text-muted-foreground tabular-nums"
    >
      0%
      <div className="grow">
        <div className="relative h-5 font-semibold whitespace-nowrap text-ink">
          <span className="absolute" style={place(needs)}>
            {percent(needs)} needed
          </span>
        </div>
        <div className="relative h-6 border-b-2 border-ink">
          {Array.from({ length: 21 }, (_, i) => (
            <span
              key={i}
              className={`absolute bottom-0 w-px bg-slot-border ${i % 10 ? "h-1.5" : "h-3"}`}
              style={{ left: `${i * 5}%` }}
            />
          ))}
          <span
            className={`absolute bottom-0 h-3 opacity-30 ${enough ? "bg-accent" : "bg-muted-foreground"}`}
            style={{
              left: `${Math.min(needs, model) * 100}%`,
              right: `${100 - Math.max(needs, model) * 100}%`,
            }}
          />
          <span
            className="absolute inset-y-0 w-0.75 -translate-x-1/2 bg-ink"
            style={{ left: `${needs * 100}%` }}
          />
          <span
            className={`absolute top-2 -bottom-1.5 w-1 -translate-x-1/2 ${enough ? "bg-accent" : "bg-muted-foreground"}`}
            style={{ left: `${model * 100}%` }}
          />
        </div>
        <div
          className={`relative mt-1.5 h-5 font-semibold whitespace-nowrap ${enough ? "text-accent" : "text-ink"}`}
        >
          <span className="absolute" style={place(model)}>
            {percent(model)} expected
          </span>
        </div>
      </div>
      100%
    </div>
  );
}

/**
 * How often the bold call has to work. A warning hides it, and what would flip the call: they'd
 * rest on the numbers it says not to trust.
 */
function Need({ shown: { breakEven, summary, warning } }: { shown: Shown }) {
  if (warning || !breakEven || !summary.rows[0]!.gapRange) return null;
  return (
    <div className="mt-5 max-lg:border-t max-lg:pt-4">
      <h3 className="text-lg font-bold text-ink">How often it has to work</h3>
      {breakEven.needs > 0 && breakEven.needs < 1 && <Scale {...breakEven} />}
      <p className="mt-1 text-[0.9375rem]">{needs(breakEven)}</p>
    </div>
  );
}

/** The nearest changes that put another option ahead. */
function Flips({ shown, onChange }: { shown: Shown; onChange: (s: Situation) => void }) {
  const { flips, stale, summary, warning } = shown;
  if (warning || !flips || !summary.rows[0]!.gapRange) return null;
  return (
    <div>
      <h3 className="text-lg font-bold text-ink">What would flip it?</h3>
      {flips.length > 0 ? (
        <>
          <ul className={`mt-2 border-t transition-opacity ${stale ? "opacity-50" : ""}`}>
            {flips.map((f) => (
              <li key={f.change} className="border-b">
                <button
                  type="button"
                  disabled={stale}
                  onClick={() => onChange(f.situation)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-ink transition-colors hover:bg-slot"
                >
                  <span className="font-semibold underline decoration-slot-border underline-offset-4">
                    {f.change}
                  </span>
                  <span className="text-sm whitespace-nowrap">{NAME[f.action]}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted-foreground">
            Each changes one thing and keeps the rest. Tap to try it. Right at the tipping point,
            it&apos;s usually a close call.
          </p>
        </>
      ) : (
        <p className="mt-1">No single change we tried flips it.</p>
      )}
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

/** How an option stands against the best one. Nothing without a label: the numbers aren't up to it. */
function Standing({ row, summary }: { row: Row; summary: Summary }) {
  if (!summary.label) return summary.rows[0]!.wins && "No verdict";
  if (row.tooClose) return <strong className="font-bold text-ink">Too close</strong>;
  return (
    <>
      <strong className="block font-bold text-ink">{signed(row.gap)} points</strong>
      {row === summary.rows[0] ? "over" : "against"} {NAME[row.versus].toLowerCase()}
    </>
  );
}

/** What the curves mean. Most clear calls have curves that overlap, so that has to be explained. */
function Reading({ summary, shapes }: { summary: Summary; shapes: Map<Action, Shape> }) {
  const [best, ...rest] = summary.rows as [Row, ...Row[]];
  if (!best.winRange) return null;
  const curve = shapes.get(best.action)?.points;
  if (!curve)
    return (
      <p>
        No curves here. This is a weak spot, so the real doubt may be wider than these 90% ranges.
      </p>
    );
  const overlap = rest.some((r) => shapes.get(r.action)!.points.at(-1)![0] > curve[0]![0]);
  return (
    <>
      {summary.label === "clear" && overlap && (
        <p className="mb-1.5 text-ink">
          <strong className="font-bold">The curves overlap, but it&apos;s still clear.</strong> What
          moves one option&apos;s chance usually moves the others too, so we compare them directly.
          The lead over the next best option is {spread(best.gapRange!, plain)} points.
        </p>
      )}
      <p>
        Each curve shows how sure the model is about that chance, not how the game might go. Wider
        means less sure. 90% of it is between the two end marks.
      </p>
    </>
  );
}

const ROW =
  "grid grid-cols-[7rem_1fr_4.5rem] items-center gap-x-2.5 md:grid-cols-[8rem_1fr_4.625rem_6rem_6.75rem] md:gap-x-4";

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
  const warned = warning !== null;
  const { shapes, axis } = useMemo(() => {
    const shapes = new Map(
      summary.rows.flatMap((r) => {
        const shape = warned ? null : shapeOf(r);
        return shape ? [[r.action, shape] as const] : [];
      }),
    );
    return { shapes, axis: axisFor(summary.rows, shapes) };
  }, [summary, warned]);
  const chosen = next[picked];
  const us = label(situation, situation.ball);
  return (
    <>
      <div
        data-verdict
        className="grid gap-x-10 lg:grid-cols-[18.5rem_1fr] lg:grid-rows-[auto_1fr] xl:grid-cols-[21.875rem_1fr]"
      >
        <div>
          <h2 className="text-verdict font-bold text-balance text-ink">{summary.headline}</h2>
          <p className="mt-1.5 text-pretty text-ink md:text-[1.0625rem]">{summary.detail}</p>
          {warning && (
            <div role="note" className="mt-3 border-2 border-low px-3.5">
              <details>
                <summary className="py-2.5 font-bold text-low">
                  {warning.title}. Don&apos;t rely on this one.
                </summary>
                {warning.reasons.map((r) => (
                  <p key={r} className="pb-3 text-sm">
                    {r}
                  </p>
                ))}
              </details>
            </div>
          )}
        </div>
        <div className="mt-4 lg:col-start-2 lg:row-span-2 lg:mt-1">
          <div
            aria-hidden
            className={`${ROW} items-end border-b-2 border-ink pb-1.5 text-[0.8125rem] leading-tight text-muted-foreground`}
          >
            <span>Option</span>
            <span>{us}&apos;s chance to win, and how sure</span>
            <span className="text-right">To win</span>
            <span className="text-right max-md:hidden">90% range</span>
            <span className="pr-2 text-right max-md:hidden">Gap</span>
          </div>
          <div role="group" aria-label={`${us}'s chance to win with each option`}>
            {choices(situation.moment).map((action) => {
              const row = summary.rows.find((r) => r.action === action);
              // On fourth down a kick that's too long is worth saying. Earlier, nobody would ask.
              if (!row)
                return situation.moment !== 4 ? null : (
                  <p
                    key={action}
                    className="flex min-h-14 items-center gap-2.5 border-b text-sm text-muted-foreground md:gap-4"
                  >
                    <span className="w-28 shrink-0 text-base font-bold md:w-32 md:text-[1.0625rem]">
                      {NAME[action]}
                    </span>
                    <span>
                      Too far: {kick} yards. The model stops at {LONGEST_KICK}.
                    </span>
                  </p>
                );
              const strong = backed(row, summary);
              const on = picked === action;
              return (
                <button
                  key={action}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(action)}
                  className={`${ROW} min-h-19 w-full border-b py-1.5 text-left transition-colors ${strong ? "bg-accent-soft shadow-[inset_4px_0_var(--accent)]" : on ? "bg-panel" : "hover:bg-panel"} ${on && row !== summary.rows[0] ? "outline-2 -outline-offset-2 outline-ink" : ""}`}
                >
                  <span className={strong || on ? "pl-3.5" : ""}>
                    <span className="block leading-tight font-bold text-ink md:text-[1.0625rem]">
                      {NAME[action]}
                    </span>
                    <span className="mt-0.5 block text-[0.8125rem] leading-snug text-muted-foreground">
                      {success(row, kick)}
                    </span>
                  </span>
                  <Plot row={row} shape={shapes.get(action)} axis={axis} strong={strong} />
                  <span className="text-right tabular-nums max-md:pr-1.5">
                    <strong
                      className={`block text-[1.625rem] leading-none font-bold tracking-tight md:text-3xl ${strong ? "text-accent" : "text-ink"}`}
                    >
                      {percent(row.win)}
                    </strong>
                    <span className="mt-0.5 block text-[0.8125rem] whitespace-nowrap text-muted-foreground md:hidden">
                      {row.winRange && rangeText(row.winRange).replace("% to", " to")}
                    </span>
                  </span>
                  <span className="text-right text-[0.9375rem] whitespace-nowrap text-ink tabular-nums max-md:hidden">
                    {row.winRange && rangeText(row.winRange)}
                  </span>
                  <span className="pr-2 text-right text-sm leading-snug text-muted-foreground tabular-nums max-md:hidden">
                    <Standing row={row} summary={summary} />
                  </span>
                </button>
              );
            })}
            <div aria-hidden className={ROW}>
              <span className="relative col-start-2 block h-6 pt-1 text-[0.8125rem] text-muted-foreground tabular-nums">
                {axis.ticks.map((t) => (
                  <span
                    key={t}
                    className="absolute -translate-x-1/2 max-[359px]:even:hidden"
                    style={{ left: `${along(t, axis)}%` }}
                  >
                    {percent(t)}
                  </span>
                ))}
              </span>
            </div>
          </div>
          <div className="mt-1.5 flex flex-wrap items-start justify-between gap-x-8 gap-y-1">
            <div className="max-w-md grow basis-72 text-sm text-pretty text-muted-foreground">
              <Reading summary={summary} shapes={shapes} />
            </div>
            {share}
          </div>
        </div>
        <Need shown={shown} />
      </div>
      {summary.rows.some((r) => r.usual !== null) && (
        <p className="mt-3 text-sm text-muted-foreground">
          This is how each call has worked out on average, not advice. Coaches pick plays to fit the
          defense in front of them, and the data doesn&apos;t show it.
        </p>
      )}
      <div className="mt-5 grid gap-x-10 gap-y-6 border-t pt-4 md:auto-cols-fr md:grid-flow-col">
        {chosen && <Endings action={picked} next={chosen} s={situation} />}
        <Flips shown={shown} onChange={onChange} />
        {summary.rows[0]!.wins && (
          <div className="max-w-xl">
            <h3 className="text-lg font-bold text-ink">How sure is the model?</h3>
            <p className="mt-1 text-[0.9375rem]">
              We rebuilt it 50 times on reshuffled games, then spread the results out to allow for
              mistakes all 50 share. Each range shows where 90% of the answers land.
            </p>
            <Link
              href="/model"
              className="flex min-h-11 w-fit items-center font-semibold text-accent underline underline-offset-4"
            >
              See how it did on real games
            </Link>
          </div>
        )}
      </div>
      {summary.rows[0]!.gapRange && <Numbers summary={summary} />}
    </>
  );
}

function Numbers({ summary }: { summary: Summary }) {
  const versions = summary.rows[0]!.wins!.length;
  return (
    <details className="mt-4 border-t">
      <summary className="py-2.5 font-extrabold text-ink">Exact numbers</summary>
      <table className="w-full max-w-3xl text-left text-sm tabular-nums">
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
      <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
        The gray ranges are 90% ranges from {versions} versions of the model, each fitted to a
        reshuffled set of games, plus room for mistakes they all share. Options are compared inside
        each version, so two curves can overlap and still have a winner. A gap under 0.5 points, or
        a range that reaches zero, counts as too close.
      </p>
      {summary.label && (
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Came out best: {summary.rows.map((r) => `${NAME[r.action]} in ${r.best}`).join(", ")} of{" "}
          {versions}. The versions share mistakes, so even an option that always wins can be a close
          call.
        </p>
      )}
    </details>
  );
}
