"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { problems, situationText, type Action, type Situation } from "@dwl/gamecall-engine";
import { toLink } from "@/lib/link";
import { recorded } from "@/lib/similar";
import { useAnswer } from "@/lib/use-answer";
import { AnswerCard } from "./answer";
import { AnswerBar } from "./answer-bar";
import { Conditions, Matchup } from "./conditions";
import { Field } from "./field";
import { Scoreboard } from "./scoreboard";
import { Share } from "./share";
import { Similar } from "./similar";

/** The text once it has stopped changing, so a drag isn't read out yard by yard. */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 700);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

/** `note` is about the link that opened the page, so it goes once the reader changes anything. */
export function Tool({ start, note }: { start: Situation; note?: string | null }) {
  const [situation, setSituation] = useState(start);
  const [picked, setPicked] = useState<Action | null>(null);
  const answer = useRef<HTMLElement>(null);
  const why = useMemo(() => problems(situation), [situation]);
  const { shown, failed } = useAnswer(why.length ? null : situation);

  const best = shown?.summary.rows[0]!.action;
  const action = shown?.summary.rows.some((r) => r.action === picked) ? picked! : best;
  const next = action && shown?.next[action];
  const ranges = !!shown?.summary.rows[0]!.wins;
  const spoken = useSettled(
    why.length
      ? `That can't happen. ${why.join(" ")}`
      : shown
        ? [
            `${situationText(shown.situation)}.`,
            shown.summary.headline,
            shown.summary.detail,
            shown.warning ? `Warning. ${shown.warning.title}.` : "",
          ].join(" ")
        : "",
  );

  // On a shared link's page the address follows the board, so copying it shares what's shown.
  const link = useSettled(toLink(why.length ? start : situation));
  // It stays as it was opened until the first change, then follows, even back to the start.
  const moved = useRef(false);
  useEffect(() => {
    moved.current ||= link !== toLink(start);
    if (window.location.pathname === "/call" && moved.current)
      window.history.replaceState(null, "", link);
  }, [link, start]);

  // The list the reader pressed is about to change, so take them back up to the new answer.
  const tryFlip = (s: Situation) => {
    setSituation(s);
    setPicked(null);
    answer.current?.focus();
  };

  return (
    <div>
      <p role="status" className="sr-only">
        {spoken}
      </p>
      {note && situation === start && (
        <p role="note" className="mb-3 rounded-md bg-slot px-3 py-2 text-ink">
          {note}
        </p>
      )}
      <Scoreboard value={situation} onChange={setSituation} />
      <div className="mt-2 grid gap-x-8 gap-y-6 lg:grid-cols-[1.6fr_1fr] lg:items-start">
        <Field
          value={situation}
          onChange={setSituation}
          next={!why.length && action && next ? { action, next } : null}
        />
        <section
          aria-label="Answer"
          ref={answer}
          tabIndex={-1}
          className="min-h-120 scroll-mt-4 outline-none rounded-card bg-panel p-4 md:p-6 lg:row-span-3 lg:mt-2"
        >
          {why.length > 0 ? (
            <>
              <h2 className="font-display text-verdict font-bold text-ink">
                That can&apos;t happen.
              </h2>
              {why.map((w) => (
                <p key={w} className="mt-2">
                  {w}
                </p>
              ))}
            </>
          ) : failed === "main" ? (
            <p>The model didn&apos;t load. Check your connection and reload the page.</p>
          ) : shown && action ? (
            <>
              <AnswerCard
                shown={shown}
                picked={action}
                onPick={setPicked}
                onChange={tryFlip}
                share={<Share situation={situation} />}
              />
              {failed === "draws" && (
                <p className="mt-3 font-semibold text-ink">
                  The curves didn&apos;t load, so this doesn&apos;t say how sure it is. Reload to
                  try again.
                </p>
              )}
            </>
          ) : (
            <div aria-hidden className="animate-pulse space-y-6">
              <div className="h-10 w-3/5 rounded-md bg-slot" />
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-24 rounded-md bg-slot" />
              ))}
            </div>
          )}
        </section>
        {/* Under the answer on a phone. On a wide screen, beside it and below the controls. */}
        {!why.length && shown && recorded(shown.situation) && (
          <div className="lg:order-last">
            <Similar situation={shown.situation} wait={!ranges && failed !== "draws"} />
          </div>
        )}
        <div className="grid gap-x-10 gap-y-8 px-1 md:grid-cols-2">
          <Conditions value={situation} onChange={setSituation} />
          <Matchup value={situation} />
        </div>
      </div>
      <AnswerBar shown={shown} impossible={why.length > 0} answer={answer} />
    </div>
  );
}
