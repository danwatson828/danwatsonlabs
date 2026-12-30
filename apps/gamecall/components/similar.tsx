"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { gunzip, type Situation } from "@dwl/gamecall-engine";
import type { Choice } from "@/lib/coaches";
import { CHOICE } from "@/lib/coach-text";
import { whenText } from "@/lib/games";
import {
  choseText,
  loosenedText,
  matchText,
  pastText,
  resultText,
  similar,
  tally,
  unpack,
  workedText,
  type Past,
  type Similar as Found,
} from "@/lib/similar";
import { Pick } from "./coaches/pick";
import { Fold } from "./fold";

type File = "recent" | "older" | "tries";
const LISTED = 5;

/** Kept for the visit, since the section comes and goes with the down. A failure isn't kept. */
const files = new Map<File, Promise<Past[]>>();
function load(name: File): Promise<Past[]> {
  const had = files.get(name);
  if (had) return had;
  const got = fetch(`/data/similar/${name}.bin.gz`).then(async (answer) => {
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    return unpack(await gunzip(await answer.arrayBuffer()));
  });
  files.set(name, got);
  got.catch(() => files.delete(name));
  return got;
}

/** The named file's plays once it's asked for. */
function usePlays(name: File | null, attempt: number) {
  const [got, set] = useState<Partial<Record<File, Past[] | "failed">>>({});
  useEffect(() => {
    if (!name) return;
    let gone = false;
    load(name).then(
      (plays) => !gone && set((was) => ({ ...was, [name]: plays })),
      () => !gone && set((was) => ({ ...was, [name]: "failed" })),
    );
    return () => {
      gone = true;
    };
  }, [name, attempt]);
  return name ? got[name] : undefined;
}

/**
 * Real plays from spots like this one. Nothing is fetched until the reader gets near it, or opens
 * it on a phone, so it never competes with the answer. `wait` holds it back until the answer's own files are in.
 */
export function Similar({ situation: now, wait }: { situation: Situation; wait: boolean }) {
  const situation = useDeferredValue(now);
  const [near, setNear] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Closed, the body has no box, so it never counts as near.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (wait) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry!.isIntersecting) setNear(true);
      },
      { rootMargin: "200px" },
    );
    seen.observe(body.current!);
    return () => seen.disconnect();
  }, [wait]);

  const isTry = situation.moment === "try";
  const plays = usePlays(near ? (isTry ? "tries" : "recent") : null, attempt);
  const ready = Array.isArray(plays) ? plays : null;
  const first = useMemo(() => ready && similar(situation, ready, null), [situation, ready]);
  const older = usePlays(first === "older" ? "older" : null, attempt);
  const found = useMemo(
    () =>
      first !== "older" ? first : Array.isArray(older) ? similar(situation, ready!, older) : null,
    [first, older, ready, situation],
  );
  const failed = plays === "failed" || (first === "older" && older === "failed");

  return (
    <Fold
      title="Similar situations"
      about="Real plays from spots like this, and how they turned out"
      className="md:min-h-96 md:rounded-card md:bg-panel md:p-6"
      bodyClass="max-md:min-h-80"
      body={body}
    >
      {failed ? (
        <>
          <p role="status" className="mt-2">
            The past plays didn&apos;t load. The answer above doesn&apos;t need them.
          </p>
          <button
            type="button"
            onClick={() => setAttempt(attempt + 1)}
            className="mt-3 min-h-11 rounded-lg bg-slot px-5 font-semibold text-ink hover:bg-slot-stripe"
          >
            Try again
          </button>
        </>
      ) : found && found !== "older" ? (
        <Plays key={isTry ? "try" : "fourth"} found={found} isTry={isTry} />
      ) : (
        <p className="mt-2">Finding plays like this…</p>
      )}
    </Fold>
  );
}

function Plays({ found, isTry }: { found: Found; isTry: boolean }) {
  const { plays, few } = found;
  const tallies = useMemo(() => tally(plays), [plays]);
  const loosened = loosenedText(found);
  return (
    <>
      <p className="mt-1 text-ink">
        <strong className="font-display text-score font-bold tabular-nums">
          {plays.length.toLocaleString("en-US")}
        </strong>{" "}
        <span className="font-display text-2xl font-semibold">
          real {plays.length === 1 ? "play" : "plays"}
        </span>
      </p>
      {plays.length > 0 && (
        <p className="mt-1 text-lg text-pretty text-ink">{choseText(tallies, plays.length)}</p>
      )}
      {few && (
        <p className="mt-2 font-semibold text-pretty text-ink">
          Coaches have rarely faced this, so the answer rests on the model rather than on examples.
        </p>
      )}
      {tallies.length > 0 && (
        <ul aria-label="How each choice worked out" className="mt-3 grid gap-2">
          {tallies.map((t) => (
            <li key={t.choice} className="flex items-baseline gap-3 border-t pt-2">
              <strong className="w-12 shrink-0 text-right font-display text-2xl leading-none font-bold text-ink tabular-nums">
                {t.n.toLocaleString("en-US")}
              </strong>
              <span>
                <span className="block font-semibold text-ink">{CHOICE[t.choice]}</span>
                <span className="block text-sm">{workedText(t)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-sm text-pretty text-muted-foreground">
        <strong className="font-semibold text-ink">Counted:</strong> {matchText(found.match)}{" "}
        {loosened} Team strength and timeouts aren&apos;t matched.
      </p>
      <p className="mt-2 text-sm text-pretty text-muted-foreground">
        <strong className="font-semibold text-ink">Examples, not the calculation.</strong> Teams
        that went for {isTry ? "two" : "it"} weren&apos;t a random sample: coaches go when they
        trust their offense or have a play they like. So these rates don&apos;t show which choice is
        best.
      </p>
      {plays.length > 0 && <List plays={plays} choices={tallies.map((t) => t.choice)} />}
    </>
  );
}

function List({ plays, choices }: { plays: Past[]; choices: Choice[] }) {
  const [asked, setAsked] = useState<Choice | "all">("all");
  const [shown, setShown] = useState(LISTED);
  // The choice may be gone once the situation changes.
  const only = asked !== "all" && choices.includes(asked) ? asked : "all";
  const rows = only === "all" ? plays : plays.filter((p) => p.result.choice === only);
  return (
    <>
      <h3 className="mt-5 font-semibold text-ink">Closest first</h3>
      {choices.length > 1 && (
        <div className="mt-2">
          <Pick<Choice | "all">
            label="Which plays to list"
            value={only}
            options={[["all", "All"], ...choices.map((c) => [c, SHORT[c]] as [Choice, string])]}
            onChange={(c) => {
              setAsked(c);
              setShown(LISTED);
            }}
          />
        </div>
      )}
      <ul className="mt-2">
        {rows.slice(0, shown).map((p) => (
          <li key={`${p.game.id}.${p.call}`} className="border-t">
            {/* A new tab, so the reader's own situation is still here when they come back. */}
            <a
              href={`/games?game=${p.game.id}&call=${p.call}`}
              target="_blank"
              className="-mx-2 block rounded-md px-2 py-3 hover:bg-slot"
            >
              <span className="block text-sm text-muted-foreground tabular-nums">
                {whenText(p.game)} · {p.game.away} {p.game.neutral ? "vs" : "at"} {p.game.home}
              </span>
              <span className="block font-semibold text-ink underline decoration-muted-foreground underline-offset-4">
                {resultText(p)}
                <span className="sr-only"> (opens the game in a new tab)</span>
              </span>
              <span className="block text-sm tabular-nums">{pastText(p)}</span>
            </a>
          </li>
        ))}
      </ul>
      {rows.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + 20)}
          className="mt-3 min-h-11 w-full rounded-lg bg-slot font-semibold text-ink hover:bg-slot-stripe"
        >
          Show more ({(rows.length - shown).toLocaleString("en-US")} left)
        </button>
      )}
    </>
  );
}

/** Short enough for four buttons on a phone. */
const SHORT: Record<Choice, string> = {
  go: "Went",
  field_goal: "Field goal",
  punt: "Punt",
  extra_point: "Kicked",
  two_point: "Went for two",
};
