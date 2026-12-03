import Link from "next/link";
import {
  CHECKS,
  REFUSED,
  chartOf,
  showValue,
  stepWords,
  type Evidence,
  type Reply,
} from "@/lib/ask";
import { compactDollars, count } from "@/lib/format";
import { YEARS } from "@/lib/types";
import { Bars } from "./bars";

function Figure({ e }: { e: Evidence }) {
  const calculated = e.column === "calculated";
  const page = e.aco_id && YEARS.some((y) => String(y) === e.period);
  const who = e.aco_name ? `${e.aco_name} (${e.aco_id})` : "All matching ACOs";
  return (
    <li className="border-t pt-4">
      <span className="block font-serif text-2xl text-ink tabular-nums">
        {showValue(e.value, e.unit)}
      </span>
      <span className="mt-1 block text-sm font-medium text-ink">{e.label}</span>
      <span className="block text-sm">
        {page ? (
          <Link
            href={`/aco/${e.aco_id}/${e.period}`}
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            {who}
          </Link>
        ) : (
          who
        )}
      </span>
      <span className="mt-1 block text-footer break-words text-subtle">
        {calculated
          ? `Calculated here from ${e.file}, PY${e.performance_year}. Not a CMS figure`
          : `${e.file}, PY${e.performance_year}, ${e.column}`}
      </span>
    </li>
  );
}

function Picture({ reply }: { reply: Reply }) {
  const chart = reply.refused ? null : chartOf(reply.steps);
  if (chart === null) return null;
  if (chart.kind === "bars") {
    const what = reply.numbers.find((n) => !n.label.endsWith(", difference"));
    return (
      <div className="mt-8">
        <h3 className="mb-4 font-semibold text-ink">{what?.label ?? "Side by side"}</h3>
        <Bars bars={chart.bars} label={what?.label ?? "Values"} />
      </div>
    );
  }
  return <BeforeAfter {...chart} />;
}

type Scenario = Extract<NonNullable<ReturnType<typeof chartOf>>, { kind: "scenario" }>;

/** Net savings before and after a what-if, on one line. The values are printed under it. */
function BeforeAfter({ before, after, low, high, min, max }: Scenario) {
  const at = (v: number) => ((v - min) / (max - min)) * 100;
  const [left, right] = [Math.min(before, after), Math.max(before, after)];
  return (
    <figure className="mt-8">
      <h3 className="font-semibold text-ink">Net savings</h3>
      <div className="relative mt-3 h-10" aria-hidden="true">
        {min < 0 && max > 0 && (
          <span className="absolute inset-y-0 w-px bg-slot-border" style={{ left: `${at(0)}%` }} />
        )}
        <span
          className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-slot-border"
          style={{ left: `${at(left)}%`, width: `${at(right) - at(left)}%` }}
        />
        <span
          className="absolute top-1/2 h-4 -translate-y-1/2 rounded-sm bg-accent/25"
          style={{ left: `${at(low)}%`, width: `${at(high) - at(low)}%` }}
        />
        <span
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-background"
          style={{ left: `${at(before)}%` }}
        />
        <span
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-accent"
          style={{ left: `${at(after)}%` }}
        />
      </div>
      <figcaption className="mt-1 flex flex-wrap gap-x-8 gap-y-1 text-sm">
        <span className="flex items-center gap-2">
          <span
            className="inline-block size-3 rounded-full border-2 border-ink"
            aria-hidden="true"
          />
          Before <b className="font-semibold text-ink tabular-nums">{compactDollars(before)}</b>
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-full bg-accent" aria-hidden="true" />
          With the change{" "}
          <b className="font-semibold text-ink tabular-nums">{compactDollars(after)}</b>
        </span>
        {low !== high && (
          <span className="flex items-center gap-2">
            <span className="inline-block h-3 w-5 rounded-sm bg-accent/25" aria-hidden="true" />
            Range{" "}
            <b className="font-semibold text-ink tabular-nums">
              {compactDollars(low)} to {compactDollars(high)}
            </b>
          </span>
        )}
      </figcaption>
    </figure>
  );
}

export function Answer({ reply }: { reply: Reply }) {
  const failed = Object.entries(reply.checks ?? {}).filter(([, ok]) => !ok);
  const checks = Object.entries(reply.checks ?? {});
  const { calls, input_tokens, output_tokens } = reply.usage;
  return (
    <article aria-label="Answer">
      <div className="rounded-card bg-accent-soft p-5 md:p-8">
        <p className="text-sm font-medium text-muted-foreground">{reply.question}</p>
        {reply.refused && (
          <p className="mt-3 text-footer font-semibold text-low">
            Declined. {REFUSED[reply.refused] ?? reply.refused}
          </p>
        )}
        <p className="mt-3 font-serif text-2xl leading-snug text-ink">{reply.text}</p>
        {reply.caveats.length > 0 && (
          <ul className="mt-5 space-y-2 border-t pt-4 text-sm" aria-label="Keep in mind">
            {reply.caveats.map((c) => (
              <li key={c.id}>
                <span className="font-semibold text-ink">Keep in mind: </span>
                {c.text}
              </li>
            ))}
          </ul>
        )}
      </div>

      <Picture reply={reply} />

      {reply.numbers.length > 0 && (
        <section className="mt-8">
          <h3 className="font-semibold text-ink">The figures, and where each came from</h3>
          <ul className="mt-4 grid gap-6 sm:grid-cols-2">
            {reply.numbers.map((e, i) => (
              <Figure key={i} e={e} />
            ))}
          </ul>
        </section>
      )}

      {reply.steps.length > 0 && (
        <section className="mt-8">
          <h3 className="font-semibold text-ink">How it got there</h3>
          <ol className="mt-3 space-y-2">
            {reply.steps.map((s, i) => {
              const { verb, details } = stepWords(s);
              return (
                <li key={i} className="rounded-md border px-4 py-3 text-sm">
                  <details>
                    <summary className="cursor-pointer">
                      <span className="font-semibold text-ink">{verb}</span>
                      <span className="break-words"> {details.join(" · ")}</span>
                      {"error" in s.result && (
                        <span className="font-semibold text-low"> · no result</span>
                      )}
                    </summary>
                    <pre
                      tabIndex={0}
                      aria-label="What the tool returned"
                      className="mt-3 max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs"
                    >
                      {JSON.stringify(s.result, null, 2)}
                    </pre>
                  </details>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {checks.length > 0 && (
        <section className="mt-8">
          <h3 className="font-semibold text-ink">
            {failed.length === 0
              ? `Passed all ${checks.length} checks`
              : `Passed ${checks.length - failed.length} of ${checks.length} checks`}
          </h3>
          <p className="mt-1 text-sm">
            Graded by code against an answer key worked out separately, with no model involved.
          </p>
          <ul className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {checks.map(([key, ok]) => (
              <li key={key} className={ok ? undefined : "font-semibold text-low"}>
                <span aria-hidden="true">{ok ? "✓ " : "✗ "}</span>
                {ok ? "" : "Failed: "}
                {CHECKS[key] ?? key}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-8 text-footer text-subtle">
        {reply.recorded_at
          ? `A real run, recorded ${reply.recorded_at} and replayed for free.`
          : "A live answer. It isn't graded, because there is no key for new questions, but every figure was checked against the tools."}{" "}
        {reply.models.join(", ")}, {count(calls)} {calls === 1 ? "call" : "calls"},{" "}
        {count(input_tokens)} tokens in and {count(output_tokens)} out.
      </p>
    </article>
  );
}
