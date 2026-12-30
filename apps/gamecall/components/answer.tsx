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
import { NAME, percent } from "@/lib/options";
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

/** Whether the page stands behind this option. Color says so, and only a label earns it. */
const backed = (row: Row, summary: Summary) =>
  summary.label !== null && (row === summary.rows[0] || row.tooClose);

/** One option on the scale they all share: its 50 refits as a hill, its 90% range and its chance. */
function Hill({ row, axis, strong }: { row: Row; axis: Axis; strong: boolean }) {
  const xs = Array.from(
    { length: POINTS },
    (_, i) => axis.low + ((axis.high - axis.low) * i) / (POINTS - 1),
  );
  const fill = strong ? "bg-accent" : "bg-muted-foreground";
  return (
    <span aria-hidden className="relative block h-14 md:h-22">
      {axis.ticks.map((t) => (
        <span
          key={t}
          className={`absolute inset-y-0 w-px ${Math.abs(t - 0.5) < 1e-6 ? "bg-ink" : "bg-border"}`}
          style={{ left: `${along(t, axis)}%` }}
        />
      ))}
      {row.wins && (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={`fade-in absolute inset-x-0 bottom-4 h-9 w-full md:bottom-6 md:h-12 ${strong ? "fill-accent" : "fill-muted-foreground"}`}
        >
          <polygon
            fillOpacity={0.2}
            points={`0,100 ${density(row.wins, xs, (axis.high - axis.low) / 90, row.margin)
              .map((h, i) => `${(i / (POINTS - 1)) * 100},${100 - 100 * h}`)
              .join(" ")} 100,100`}
          />
        </svg>
      )}
      {row.winRange && (
        <span
          className={`fade-in absolute bottom-3.25 h-1.5 md:bottom-5.25 ${fill}`}
          style={{
            left: `${along(row.winRange[0], axis)}%`,
            right: `${100 - along(row.winRange[1], axis)}%`,
          }}
        />
      )}
      <span
        className={`absolute bottom-2 size-4 -translate-x-1/2 rounded-full border-2 border-background md:bottom-4 ${fill}`}
        style={{ left: `${along(row.win, axis)}%` }}
      />
    </span>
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
    <div>
      <h3 className="font-extrabold text-ink">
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
 * How often the bold call has to work, and the nearest changes that put another option ahead. A
 * warning hides both: they'd rest on the numbers it says not to trust.
 */
function Tipping({ shown, onChange }: { shown: Shown; onChange: (s: Situation) => void }) {
  const { breakEven, flips, stale, summary, warning } = shown;
  if (warning || !summary.rows[0]!.gapRange) return null;
  const list = flips ?? [];
  if (!breakEven && !flips) return null;
  return (
    <div>
      <h3 className="font-extrabold text-ink">
        {flips ? "What would flip it?" : "How often it has to work"}
      </h3>
      {breakEven && breakEven.needs > 0 && breakEven.needs < 1 && <Scale {...breakEven} />}
      {breakEven && <p className="mt-1">{needs(breakEven)}</p>}
      {list.length > 0 && (
        <>
          <ul className={`mt-2 border-t transition-opacity ${stale ? "opacity-50" : ""}`}>
            {list.map((f) => (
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

/** How an option stands against the best one. Nothing without a label: the numbers aren't up to it. */
function Standing({ row, summary }: { row: Row; summary: Summary }) {
  if (!summary.label) return null;
  if (row.tooClose) return <span className="font-semibold text-ink">Too close</span>;
  const best = row === summary.rows[0];
  return (
    <>
      <span className="md:hidden">{best ? "Best" : ""}</span>
      <span className="max-md:hidden">
        <strong className="block font-extrabold text-ink">{signed(row.gap)} points</strong>
        {best ? "over" : "against"} {NAME[row.versus].toLowerCase()}
      </span>
    </>
  );
}

const ROW =
  "grid grid-cols-[1fr_auto] gap-x-3 md:grid-cols-[14rem_1fr_6rem_8rem] md:items-center md:gap-x-5";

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
      <div data-verdict>
        <h2 className="max-w-4xl text-verdict font-extrabold text-balance text-ink">
          {summary.headline}
        </h2>
        <p className="mt-2 text-lg text-pretty text-ink md:text-xl">{summary.detail}</p>
        {warning && (
          <div role="note" className="mt-4 max-w-3xl border-2 border-low px-3.5">
            <details>
              <summary className="py-2.5 font-extrabold text-low">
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
        <div className="mt-6 flex flex-wrap items-end justify-between gap-x-6 border-t border-ink pt-2.5">
          <div className="pb-1">
            <h3 className="font-extrabold text-ink">
              {label(situation, situation.ball)}&apos;s chance to win with each option
            </h3>
            {summary.rows[0]!.wins && (
              <p className="text-sm text-muted-foreground">
                Hills far apart make an easy call. Hills on top of each other are usually a close
                call.
              </p>
            )}
          </div>
          {share}
        </div>
        <div role="group" aria-label="Chance to win with each option" className="mt-1">
          {choices(situation.moment).map((action) => {
            const row = summary.rows.find((r) => r.action === action);
            // On fourth down a kick that's too long is worth saying. Earlier, nobody would ask.
            if (!row)
              return situation.moment !== 4 ? null : (
                <p key={action} className="border-b px-2 py-3 text-sm text-muted-foreground">
                  <span className="mr-2 text-lg font-extrabold">{NAME[action]}</span>
                  Too far: {kick} yards. The model stops at {LONGEST_KICK}.
                </p>
              );
            const strong = backed(row, summary);
            return (
              <button
                key={action}
                type="button"
                aria-pressed={picked === action}
                onClick={() => onPick(action)}
                className={`${ROW} w-full border-b text-left transition-colors max-md:pt-2.5 md:px-2 ${picked === action ? "bg-panel" : "hover:bg-panel"}`}
              >
                <span className="max-md:pl-2">
                  <span className="block text-lg leading-tight font-extrabold text-ink md:text-xl">
                    {NAME[action]}
                  </span>
                  <span className="block text-sm text-pretty text-muted-foreground">
                    {success(row, kick)}
                  </span>
                </span>
                <span className="text-right max-md:pr-2 md:order-3">
                  <span className="mr-2 text-sm text-muted-foreground md:hidden">
                    <Standing row={row} summary={summary} />
                  </span>
                  <strong
                    className={`text-3xl leading-none font-extrabold tabular-nums md:text-4xl ${strong ? "text-accent" : "text-ink"}`}
                  >
                    {percent(row.win)}
                  </strong>
                  <span className="block text-sm text-muted-foreground tabular-nums">
                    {row.winRange ? spread(row.winRange, percent) : "to win"}
                  </span>
                </span>
                <span className="max-md:col-span-2 md:order-2">
                  <Hill row={row} axis={axis} strong={strong} />
                </span>
                <span className="text-right text-sm text-muted-foreground tabular-nums max-md:hidden md:order-4">
                  <Standing row={row} summary={summary} />
                </span>
              </button>
            );
          })}
          <div aria-hidden className={`${ROW} mt-1 md:px-2`}>
            <span className="relative block h-5 text-[0.8125rem] text-muted-foreground tabular-nums max-md:col-span-2 md:col-start-2">
              {axis.ticks.map((t) => (
                <span
                  key={t}
                  className="absolute -translate-x-1/2"
                  style={{ left: `${along(t, axis)}%` }}
                >
                  {percent(t)}
                </span>
              ))}
            </span>
          </div>
        </div>
      </div>
      {summary.rows.some((r) => r.usual !== null) && (
        <p className="mt-3 text-sm text-muted-foreground">
          This is how each call has worked out on average, not advice. Coaches pick plays to fit the
          defense in front of them, and the data doesn&apos;t show it.
        </p>
      )}
      <div className="mt-4 grid gap-x-10 gap-y-7 border-t pt-4 md:auto-cols-fr md:grid-flow-col">
        <Tipping shown={shown} onChange={onChange} />
        {chosen && <Endings action={picked} next={chosen} s={situation} />}
        {summary.rows[0]!.wins && (
          <div className="max-w-xl">
            <h3 className="font-extrabold text-ink">How sure is the model?</h3>
            <p className="mt-1 text-sm">
              We rebuilt it 50 times on reshuffled games, then spread the results out to allow for
              mistakes all 50 share. Each hill shows where that option&apos;s chance to win landed.
              The bar under it is the 90% range.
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
        each version, so two hills can overlap and still have a winner. A gap under 0.5 points, or a
        range that reaches zero, counts as too close.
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
