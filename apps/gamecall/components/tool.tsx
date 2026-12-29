"use client";

import { useMemo, useState } from "react";
import { DEFAULT, problems, situationText } from "@dwl/gamecall-engine";
import { useAnswer } from "@/lib/use-answer";
import { AnswerCard } from "./answer";
import { Inputs } from "./inputs";

export function Tool() {
  const [situation, setSituation] = useState(DEFAULT);
  const why = useMemo(() => problems(situation), [situation]);
  const { shown, failed } = useAnswer(why.length ? null : situation);

  return (
    <div className="grid gap-8 md:grid-cols-2 md:items-start">
      <section
        aria-label="Answer"
        className="min-h-96 rounded-card border p-4 md:sticky md:top-4 md:order-2 md:p-6"
      >
        <p role="status" className="sr-only">
          {why.length > 0
            ? `That can't happen. ${why.join(" ")}`
            : shown &&
              [
                situationText(shown.situation),
                shown.summary.headline,
                shown.summary.detail,
                shown.warning && `Warning. ${shown.warning.title}.`,
              ]
                .filter(Boolean)
                .join(" ")}
        </p>
        {why.length > 0 ? (
          <>
            <h2 className="font-serif text-subheading text-ink">That can&apos;t happen.</h2>
            {why.map((w) => (
              <p key={w} className="mt-2">
                {w}
              </p>
            ))}
          </>
        ) : failed === "main" ? (
          <p>The model didn&apos;t load. Check your connection and reload the page.</p>
        ) : shown ? (
          <>
            <AnswerCard shown={shown} />
            {failed === "draws" && (
              <p className="mt-3 font-semibold text-ink">
                The ranges didn&apos;t load, so this doesn&apos;t say how sure it is. Reload to try
                again.
              </p>
            )}
          </>
        ) : (
          <p>Working it out…</p>
        )}
      </section>
      <section aria-labelledby="situation" className="md:order-1">
        <h2 id="situation" className="mb-3 font-serif text-subheading text-ink">
          Set the situation
        </h2>
        {/* On a phone the full answer is above the fold by now, so its first line comes along. The
            status line above already reads it out. */}
        <p
          aria-hidden
          className="sticky top-0 z-10 -mx-4 mb-4 border-y bg-background px-4 py-2 font-semibold text-ink md:hidden"
        >
          {why[0] ?? shown?.summary.headline ?? "…"}
        </p>
        <Inputs value={situation} onChange={setSituation} />
      </section>
    </div>
  );
}
